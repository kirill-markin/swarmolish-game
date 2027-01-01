import assert from 'node:assert/strict'
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import { build } from 'vite'
import { checkPortalFiles } from '../scripts/portal-files.ts'
import { platforms } from '../vite.config.mjs'

test('a nested portal build requires local lazy modules, workers and their assets', async t => {
  const root = await mkdtemp(join(tmpdir(), 'swarmolish-portal-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  await writeFile(join(root, 'index.html'), '<script type="module" src="./start.js"></script>')
  await writeFile(join(root, 'start.js'), "import('./battle.js')")
  await writeFile(join(root, 'battle.js'), "import rain from './rain.mp3'; fetch(rain); new Worker(new URL('./army.js', import.meta.url), { type: 'module' })")
  await writeFile(join(root, 'army.js'), "postMessage(new URL('./units.webp', import.meta.url).href)")
  await writeFile(join(root, 'rain.mp3'), 'rain')
  await writeFile(join(root, 'units.webp'), 'sprite')
  const configFile = fileURLToPath(new URL('../vite.config.mjs', import.meta.url))
  await build({ root, configFile, base: './', mode: 'standalone', logLevel: 'silent',
    build: { assetsInlineLimit: 0 } })
  const dist = join(root, 'dist')
  const files = ['index.html', ...(await readdir(join(dist, 'assets'))).map(name => 'assets/' + name)]
  const audit = entries => checkPortalFiles(dist, entries, platforms.standalone)
  await audit(files)
  for (const prefix of ['assets/battle-', 'assets/army-', 'assets/units-', 'assets/rain-']) {
    await assert.rejects(audit(files.filter(file => !file.startsWith(prefix))), /nonportable reference/)
  }
  const lazy = join(dist, files.find(file => file.startsWith('assets/battle-')))
  const code = await readFile(lazy, 'utf8')
  await writeFile(lazy, code + ';fetch("/feedback")')
  await assert.rejects(audit(files), /Unexpected feedback/)
  await assert.rejects(checkPortalFiles(dist, files, platforms.itch), /nonportable reference/)
  await writeFile(lazy, code + ';fetch("https://swarmolish.com/feedback")')
  await assert.rejects(checkPortalFiles(dist, files, platforms.itch), /external URL/)
  await writeFile(lazy, code + ';fetch("/settings")')
  await assert.rejects(audit(files), /nonportable reference/)
  await writeFile(lazy, code + ';fetch("https://remote.invalid/settings")')
  await assert.rejects(audit(files), /external URL/)

  const form = 'assets/feedback-12345678.js'
  const checkItch = () => checkPortalFiles(dist, [...files, form], platforms.itch)
  await writeFile(lazy, code + ';import("./feedback-12345678.js")')
  await writeFile(join(dist, form), 'fetch("https://swarmolish.com/feedback")')
  await checkItch()
  await writeFile(join(dist, form), 'fetch("https://swarmolish.com/other")')
  await assert.rejects(checkItch(), /external URL/)
  await writeFile(join(dist, form), 'document.querySelector("#feedback-email")')
  await assert.rejects(checkItch(), /Unexpected email field/)
})
