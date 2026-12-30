import { release, syncSources } from './art-sources.ts'

await syncSources(release().sources, 'pull')
