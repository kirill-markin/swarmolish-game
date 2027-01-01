import assert from 'node:assert/strict'
import test from 'node:test'
import { readTraffic, trafficReport, trafficWindow } from '../dashboard/traffic.ts'

test('HTTP traffic rejects duplicate dates and unrelated filters before querying Cloudflare', async () => {
  for (const query of ['date=2026-01-01&date=2026-01-02', 'date=', 'audience=qa', 'from=2026-01-01']) {
    await assert.rejects(readTraffic(new URLSearchParams(query), {}), RangeError)
  }
})

test('traffic windows use UTC days and stop at the current second', () => {
  const end = '2027-01-01T04:02:01Z'
  const now = Date.parse(end) + 375
  assert.deepEqual(trafficWindow([], now), { start: '2026-12-31T04:02:01Z', end })
  assert.deepEqual(trafficWindow(['2027-01-01'], now), { start: '2027-01-01T00:00:00Z', end })
  assert.deepEqual(trafficWindow(['2026-12-31'], now), { start: '2026-12-31T00:00:00Z', end: '2027-01-01T00:00:00Z' })
  assert.throws(() => trafficWindow(['2026-02-29'], now))
  assert.throws(() => trafficWindow(['2027-01-02'], now))
})

test('HTTP totals keep overlapping subsets separate and distinguish missing data from zero', () => {
  const ok = { count: 2, sum: { edgeResponseBytes: 85 }, dimensions: { edgeResponseStatus: 200 } }
  const error = { count: 1, sum: { edgeResponseBytes: 11 }, dimensions: { edgeResponseStatus: 503 } }
  const zone = { website: [ok, error], rootHtml: [ok], config: [], assets: [], cdn: [error], origin: [] }
  const report = trafficReport({ viewer: { zones: [zone] } })
  assert.deepEqual(report.website, { requests: 3, responseBytes: 96, byStatus: { 200: 2, 503: 1 } })
  assert.equal(report.config.requests, 0)
  assert.equal(report.origin.averageMs, null)
  assert.throws(() => trafficReport({ viewer: { zones: [{ ...zone, config: null }] } }))
})
