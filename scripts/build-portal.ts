import { execFileSync } from 'node:child_process'
import { chmod, cp, mkdir, readFile, readdir, rename, rm, symlink, utimes, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { build } from 'vite'
import { portals } from '../vite.config.mjs'
import { cdn, download } from './art-cdn.ts'
import { restorePublished } from './published-sprites.ts'

const platform = process.argv[2]
if (!portals.includes(platform)) throw new Error('Expected a portal: ' + portals.join(', '))

async function restorePages(dir: string) {
  await mkdir(dir + '/images', { recursive: true })
  const pages = new Set<string>()
  await restorePublished(dir, digest => {
    pages.add(digest)
    return `export { default } from './images/${digest}.webp?url&no-inline'\n`
  })
  const queue = pages.values()
  async function fetchPages() {
    for (const digest of queue) {
      await writeFile(dir + '/images/' + digest + '.webp', await download(digest, 'webp'))
    }
  }
  await Promise.all(Array.from({ length: 6 }, fetchPages))
}

async function archive(dist: string, zip: string) {
  const files = ['index.html', 'favicon.svg', ...(await readdir(dist + '/assets')).map(name => 'assets/' + name)]
  const blocked = platform === 'itch' ? [] : ['analytics-client', '/analytics/', 'swarmolish.player', 'swarmolish.analytics']
  for (const file of files) {
    const path = dist + '/' + file
    if (/\.(html|js|css)$/.test(file)) {
      const code = await readFile(path, 'utf8')
      for (const token of [cdn, ...blocked]) {
        if (code.includes(token)) throw new Error(`Unexpected ${token} in ${file}`)
      }
      if (/(?:href|src)="\/|["'`]\/assets\//.test(code)) throw new Error('Root-relative asset URL in ' + file)
    }
    // Normalize ZIP metadata so a rebuild from the same revision is byte-identical.
    await chmod(path, 0o644)
    await utimes(path, 946684800, 946684800)
  }
  execFileSync('zip', ['-Xq', zip, '-@'], {
    cwd: dist, input: files.sort().join('\n') + '\n', env: { ...process.env, TZ: 'UTC' }, timeout: 30_000,
  })
}

await mkdir('portals', { recursive: true })
// Vite's output hashes depend on the input directory. Give each target a stable, exclusive root.
const stage = resolve('portals/.stage-' + platform)
await mkdir(stage)
try {
  await cp('src', stage + '/src', {
    recursive: true, filter: path => path !== 'src/generated' && !path.startsWith('src/.sprites-'),
  })
  for (const name of ['index.html', 'tsconfig.json', 'public/favicon.svg']) await cp(name, stage + '/' + name)
  await symlink(resolve('node_modules'), stage + '/node_modules', 'dir')
  await restorePages(stage + '/src/generated')
  execFileSync(resolve('node_modules/.bin/tsc'), ['--noEmit'], { cwd: stage, stdio: 'inherit', timeout: 60_000 })
  await build({ root: stage, configFile: resolve('vite.config.mjs'), base: './', mode: platform, logLevel: 'warn' })
  execFileSync(process.execPath, [resolve('scripts/budget.ts')], { cwd: stage, stdio: 'inherit', timeout: 30_000 })
  const zip = stage + '/game.zip'
  await archive(stage + '/dist', zip)
  const output = 'portals/Swarmolish-' + platform + '.zip'
  await rename(zip, output)
  console.log('Built', output)
} finally {
  await rm(stage, { recursive: true, force: true })
}
