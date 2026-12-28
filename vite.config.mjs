import { posix } from 'node:path'
import { defineConfig } from 'vite'

function retryChunkUrl(entry, name, marker) {
  return {
    name: name + '-chunk-url',
    renderChunk(code, chunk) {
      if (!chunk.facadeModuleId?.endsWith(entry)) return
      if (!code.includes(marker)) this.error(`Cannot find the ${name} chunk URL placeholder in ${entry}.`)
      const paths = chunk.dynamicImports.filter(path => posix.basename(path).startsWith(name + '-'))
      if (paths.length !== 1) this.error(`Cannot identify the emitted ${name} chunk for retries in ${entry}.`)
      const relative = posix.relative(posix.dirname(chunk.fileName), paths[0])
      return code.replaceAll(marker, JSON.stringify(relative.startsWith('.') ? relative : './' + relative))
    },
  }
}

export default defineConfig({
  plugins: [retryChunkUrl('/index.html', 'level', '__SWARMOLISH_LEVEL_CHUNK__')],
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [{
            // Compress the shared opening code together and keep dynamic dependencies separate.
            name: 'battle-runtime',
            tags: ['$initial'],
            test: id => !id.endsWith('/src/main.ts') && !id.endsWith('/index.html'),
            includeDependenciesRecursively: false,
          }],
        },
      },
    },
  },
  worker: { format: 'es', plugins: () => [retryChunkUrl('/src/simulation/worker.ts', 'defenses', '__SWARMOLISH_DEFENSE_CHUNK__')] },
})
