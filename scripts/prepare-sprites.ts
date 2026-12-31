import { existsSync, readFileSync } from 'node:fs'
import { writeFile } from 'node:fs/promises'
import { relative } from 'node:path'
import { pathToFileURL } from 'node:url'
import { generate, inputs, output, outputs, pages, renderSprites, stamp } from './sprite-files.ts'

export const key = inputs()
if (existsSync(output + '/' + stamp) && readFileSync(output + '/' + stamp, 'utf8') === key + ':' + outputs(output)) {
  console.log('Reusing verified sprite sheets.')
} else {
  await generate(async stage => {
    await renderSprites(pathToFileURL(stage + '/'))
    for (const { name, path } of pages(stage)) {
      const file = './' + relative(stage, path).replaceAll('\\', '/')
      // Battle UI also runs in Node snapshot tests, which cannot import WebP as a module.
      await writeFile(stage + '/' + name + '.ts', `export default new URL(${JSON.stringify(file + '?no-inline')}, import.meta.url).href\n`)
    }
    if (inputs() !== key) throw new Error('Sprite inputs changed during generation. Run npm run sprites again.')
    await writeFile(stage + '/' + stamp, key + ':' + outputs(stage))
  })
}
