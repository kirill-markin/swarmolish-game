import { posix } from 'node:path'
import { defineConfig } from 'vite'

function defenseChunkUrl() {
  return {
    name: 'defense-chunk-url',
    renderChunk(code, chunk) {
      if (!chunk.facadeModuleId?.endsWith('/src/simulation/worker.ts')) return
      const marker = '__SWARMOLISH_DEFENSE_CHUNK__'
      if (!code.includes(marker)) this.error('Cannot find the defense chunk URL placeholder in the simulation worker.')
      const paths = chunk.dynamicImports.filter(name => posix.basename(name).startsWith('defenses-'))
      if (paths.length !== 1) this.error('Cannot identify the emitted defense chunk for worker retries.')
      const relative = posix.relative(posix.dirname(chunk.fileName), paths[0])
      return code.replaceAll(marker, JSON.stringify(relative.startsWith('.') ? relative : './' + relative))
    },
  }
}

export default defineConfig({ worker: { format: 'es', plugins: () => [defenseChunkUrl()] } })
