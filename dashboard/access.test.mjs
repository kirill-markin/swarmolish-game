import assert from 'node:assert/strict'
import test from 'node:test'
import { generateKeyPair, SignJWT } from 'jose'
import { authorized, issuer } from './access.ts'

test('Access requires a signed, current app assertion for the owner and the dashboard origin', async () => {
  const { privateKey, publicKey } = await generateKeyPair('RS256')
  const env = { ACCESS_AUD: 'dashboard', OWNER_EMAIL: 'owner@example.test' }
  const url = 'https://analytics.swarmolish.com/api/sessions'
  const getKey = async () => publicKey
  const headers = { 'Cf-Access-Authenticated-User-Email': env.OWNER_EMAIL }
  assert.equal(await authorized(new Request(url, { headers }), env, getKey), false)
  const claims = {
    type: 'app', email: env.OWNER_EMAIL, iss: issuer, aud: [env.ACCESS_AUD],
    exp: Math.floor(Date.now() / 1000) + 60,
  }
  async function signed(url, values) {
    const jwt = await new SignJWT(values).setProtectedHeader({ alg: 'RS256' }).sign(privateKey)
    return new Request(url, { headers: { ...headers, 'Cf-Access-Jwt-Assertion': jwt } })
  }
  const valid = await signed(url, claims)
  assert.equal(await authorized(valid, env, getKey), true)
  const other = await generateKeyPair('RS256')
  assert.equal(await authorized(valid, env, async () => other.publicKey), false)
  assert.equal(await authorized(await signed('https://preview.workers.dev/', claims), env, getKey), false)
  for (const change of [{ type: 'org' }, { email: 'other@example.test' }, { iss: 'other' },
    { aud: ['other'] }, { exp: 1 }, { exp: undefined }]) {
    assert.equal(await authorized(await signed(url, { ...claims, ...change }), env, getKey), false)
  }
})
