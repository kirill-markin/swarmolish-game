import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { writeFile } from 'node:fs/promises'
import { gunzipSync } from 'node:zlib'
import { download } from './art-cdn.ts'
import { inputs, opening } from './sprite-files.ts'
import { release as readRelease } from './art-sources.ts'

export async function restorePublished(stage: string, page: (digest: string) => string) {
  // Catch forced additions and old branches that bring the original media back.
  if (existsSync('.git')) {
    const tracked = execFileSync('git', ['ls-files', '-z', '--', 'art/', 'docs/screenshots/', '*.png', '*.webp'], { encoding: 'utf8' })
    if (tracked) throw new Error('Publish artwork to R2 and remove it from Git: ' + tracked.split('\0').filter(Boolean).join(', '))
  }

  const release = readRelease()
  if (inputs(release.sources) !== release.inputs) {
    throw new Error('Sprite inputs changed. Run npm run sprites:publish locally and include sprites.lock.json.')
  }
  const archive = await download(release.manifest, 'gz')
  const pack: { files: Record<string, string>, images: Record<string, string> } =
    JSON.parse(gunzipSync(archive, { maxOutputLength: 8 * 1024 * 1024 }).toString())
  for (const [name, data] of Object.entries(pack.files)) {
    if (!opening.has(name) && !/^[\w-]+\.json$/.test(name)) throw new Error('Invalid sprite file ' + name)
    await writeFile(stage + '/' + name, Buffer.from(data, 'base64'))
  }
  for (const [name, digest] of Object.entries(pack.images)) {
    if (!/^[\w-]+\.webp$/.test(name) || !/^[a-f0-9]{64}$/.test(digest)) throw new Error('Invalid sprite page ' + name)
    await writeFile(stage + '/' + name + '.ts', page(digest))
  }
  console.log('Restored published sprites', { bytes: archive.length, pages: Object.keys(pack.images).length })
}
