import assert from 'node:assert/strict'
import test from 'node:test'
import { hash } from '../scripts/art-cdn.ts'
import archive from '../worker/archive.ts'

test('an old battle still downloads its exact terrain module after a release', async () => {
  const url = 'https://swarmolish.com/assets/world-ground-aJI0li1X.js?retry=1'
  const response = await archive.fetch(new Request(url))
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('Content-Type'), 'text/javascript')
  assert.match(response.headers.get('Cache-Control'), /immutable/)
  assert.equal(hash(Buffer.from(await response.arrayBuffer())), '9128f5afd9575474844e8d2e4866b6358b21e63b9d60aefde0c7ea9f89a2e57e')
})

test('the archive serves only hashed asset URLs and never replaces the page', async () => {
  for (const path of ['/index.html', '/assets/index.js', '/assets/sub/file-12345678.js', '/assets/file-12345678.html']) {
    const response = await archive.fetch(new Request('https://swarmolish.com' + path))
    assert.equal(response.status, 404)
    assert.equal(response.headers.get('Cache-Control'), 'no-store')
  }
})
