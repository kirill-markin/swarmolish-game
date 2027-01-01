import { cdn } from './art-cdn.ts'
import { restorePublished } from './published-sprites.ts'
import { generate } from './sprite-files.ts'

await generate(stage => restorePublished(stage, digest => `export default '${cdn}v1-${digest}.webp'\n`))
