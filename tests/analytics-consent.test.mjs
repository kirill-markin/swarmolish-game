import assert from 'node:assert/strict'
import test from 'node:test'
import { automaticKey, choiceKey, permission, playerKey, sharingChoice, testMode } from '../src/analytics-consent.ts'

test('only the current grant extends retention and regional defaults never override a choice', () => {
  const data = new Map()
  const storage = { getItem: key => data.get(key) ?? null }
  const choices = () => [sharingChoice(storage, false), sharingChoice(storage, true)]
  assert.deepEqual(choices(), ['automatic', 'ask'])
  data.set(playerKey, crypto.randomUUID())
  assert.deepEqual(choices(), ['off', 'ask'])
  data.set(automaticKey, 'v2')
  assert.deepEqual(choices(), ['automatic', 'ask'])
  data.set(choiceKey, 'yes')
  assert.deepEqual(choices(), ['off', 'ask'])
  data.set(choiceKey, permission)
  assert.deepEqual(choices(), ['explicit', 'explicit'])
  data.set(choiceKey, 'no')
  assert.deepEqual(choices(), ['off', 'off'])
})

test('test mode persists across visits without overriding the sharing choice', () => {
  const data = new Map([[choiceKey, 'no']])
  const storage = {
    getItem: key => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value),
    removeItem: key => data.delete(key),
  }
  assert.equal(testMode(storage, null), false)
  assert.equal(testMode(storage, 'test'), true)
  assert.equal(testMode(storage, null), true)
  assert.equal(sharingChoice(storage, false), 'off')
  assert.equal(testMode(storage, 'normal'), false)
  assert.equal(testMode(storage, null), false)
  assert.deepEqual([...data], [[choiceKey, 'no']])
})
