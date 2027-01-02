import assert from 'node:assert/strict'
import test from 'node:test'
import { sitemap } from '../scripts/sitemap.ts'

test('sitemap preserves dates across bundle changes and updates only changed or new pages', () => {
  const page = (path, title, version) => ({
    path, html: `<script type="application/ld+json">{"name":"${title}"}</script>
    <link rel="stylesheet" href="/assets/${version}.css"><script type="module" src="/assets/${version}.js"></script>`,
  })
  const before = sitemap([page('/', 'Game', 1), page('/play', 'Play', 1)], '', '2026-12-01')
  const after = sitemap([page('/', 'Game', 2), page('/play', 'Play free', 2), page('/bestiary/', 'Guide', 2)],
    before, '2026-12-02')
  const dates = Array.from(after.matchAll(/<lastmod>([^<]+)<\/lastmod>/g), match => match[1])
  assert.deepEqual(dates, ['2026-12-01', '2026-12-02', '2026-12-02'])
})
