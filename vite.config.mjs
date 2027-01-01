import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { posix } from 'node:path'
import { defineConfig } from 'vite'

const simulationEntry = '/src/simulation/worker.ts'
export const portals = ['itch', 'crazygames', 'poki', 'standalone']

function buildDefines(command, mode) {
  const target = mode === 'production' ? 'website' : portals.includes(mode) ? mode : 'dev'
  const platform = command === 'build' ? target : 'dev'
  const version = existsSync('.git')
    ? execFileSync('git', ['rev-parse', '--short=12', 'HEAD'], { encoding: 'utf8' }).trim()
    : 'source'
  return {
    'import.meta.env.VITE_SWARM_PLATFORM': JSON.stringify(platform),
    'import.meta.env.VITE_SWARM_VERSION': JSON.stringify(version),
    'import.meta.env.VITE_SWARM_ANALYTICS': JSON.stringify(String(platform === 'website' || platform === 'itch')),
  }
}

function isolateWorkerEntry() {
  return {
    name: 'isolate-worker-entry',
    // Vite sets this to false after applying worker.rolldownOptions.
    options(options) {
      return { ...options, preserveEntrySignatures: 'strict' }
    },
    generateBundle(_, bundle) {
      for (const chunk of Object.values(bundle)) {
        if (chunk.type !== 'chunk') continue
        for (const path of [...chunk.imports, ...chunk.dynamicImports]) {
          if (bundle[path]?.isEntry) this.error(`${chunk.fileName} imports worker entry ${path}. See docs/startup.md.`)
        }
      }
    },
  }
}

function retryChunkUrl(entry, name, marker) {
  return {
    name: name + '-chunk-url',
    renderChunk(code, chunk) {
      if (!chunk.moduleIds.some(id => id.endsWith(entry))) return
      if (!code.includes(marker)) this.error(`Cannot find the ${name} chunk URL placeholder in ${entry}.`)
      const paths = chunk.dynamicImports.filter(path => posix.basename(path).startsWith(name + '-'))
      if (paths.length !== 1) this.error(`Cannot identify the emitted ${name} chunk for retries in ${entry}.`)
      const relative = posix.relative(posix.dirname(chunk.fileName), paths[0])
      return code.replaceAll(marker, JSON.stringify(relative.startsWith('.') ? relative : './' + relative))
    },
  }
}

export default defineConfig(({ command, mode }) => ({
  define: buildDefines(command, mode),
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
  worker: {
    format: 'es',
    rolldownOptions: {
      output: {
        // Compress the simulation together behind a single-import worker entry.
        codeSplitting: {
          groups: [{ name: 'simulation', test: id => id.endsWith(simulationEntry) }],
        },
      },
    },
    plugins: () => [
      isolateWorkerEntry(),
      retryChunkUrl(simulationEntry, 'defenses', '__SWARMOLISH_DEFENSE_CHUNK__'),
    ],
  },
}))
