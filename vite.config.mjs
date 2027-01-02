import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { posix } from 'node:path'
import { defineConfig } from 'vite'
import { privateMaps } from './scripts/private-maps.ts'
import { analyticsEntry } from './scripts/analytics-entry.ts'
import { feedbackEntry } from './scripts/feedback-entry.ts'
import { feedbackEndpoint, platforms } from './src/platforms.ts'
import { pageMetadata } from './website/html.ts'

export { platforms }

const simulationEntry = '/src/simulation/worker.ts'
export const portals = Object.keys(platforms).filter(key => platforms[key].packaged)

// One locale per build. Keep HTML available before JS, including failure recovery.
export const locale = process.env.SWARM_LOCALE ?? 'en'
if (!/^[a-z]{2,3}(-[A-Za-z0-9]+)*$/.test(locale)) throw new Error('Invalid SWARM_LOCALE')
const page = JSON.parse(readFileSync(new URL(`./src/locale/${locale}/page.json`, import.meta.url), 'utf8'))

function localizePage(html, target) {
  return html.replace(/\{\{(js\.)?(\w+)\}\}/g, (_, script, key) => {
    if (key === 'playTitle' && target !== 'website') return 'Swarmolish'
    if (key === 'websiteMetadata') {
      return target === 'website' ? pageMetadata('/play', page.playTitle, page.playDescription, page) : ''
    }
    const value = key === 'lang' ? locale : page[key]
    if (typeof value !== 'string') throw new Error(`Missing ${locale} page text: ${key}`)
    if (script) return JSON.stringify(value).replaceAll('<', '\\u003c')
    return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;')
  })
}

export function localeModules() {
  if (locale === 'en') return
  return {
    name: 'locale-modules',
    enforce: 'pre',
    resolveId(source, importer) {
      if (!/^(?:\.\.?\/)+locale\/en\//.test(source)) return
      return this.resolve(source.replace('/locale/en/', `/locale/${locale}/`), importer, { skipSelf: true })
    },
  }
}

function buildPlatform(command, mode) {
  const target = mode === 'production' ? 'website' : portals.includes(mode) ? mode : 'dev'
  return command === 'build' ? target : 'dev'
}

export function buildDefines(platform) {
  const version = existsSync('.git')
    ? execFileSync('git', ['rev-parse', '--short=12', 'HEAD'], { encoding: 'utf8' }).trim()
    : 'source'
  return {
    'import.meta.env.VITE_SWARM_PLATFORM': JSON.stringify(platform),
    'import.meta.env.VITE_SWARM_VERSION': JSON.stringify(version),
    'import.meta.env.VITE_SWARM_ANALYTICS': JSON.stringify(String(platforms[platform].analytics)),
    'import.meta.env.VITE_SWARM_FEEDBACK': JSON.stringify(String(platforms[platform].feedback)),
    'import.meta.env.VITE_SWARM_FEEDBACK_EMAIL': JSON.stringify(String(platforms[platform].feedbackEmail)),
    'import.meta.env.VITE_SWARM_FEEDBACK_URL': JSON.stringify(platforms[platform].packaged ? feedbackEndpoint : '/feedback'),
    'import.meta.env.VITE_SWARM_SAVE_FILES': JSON.stringify(String(platforms[platform].saveFiles)),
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

export default defineConfig(({ command, mode }) => gameConfig(buildPlatform(command, mode)))

const gameConfig = target => ({
  define: buildDefines(target),
  plugins: [localeModules(), { name: 'localize-page', transformIndexHtml: { order: 'pre', handler: html => localizePage(html, target) } },
    platforms[target].analytics && analyticsEntry(), platforms[target].feedback && feedbackEntry(),
    target === 'website' && privateMaps()],
  build: {
    sourcemap: target === 'website' ? 'hidden' : false,
    modulePreload: {
      polyfill: false,
      resolveDependencies(url, deps, { hostType }) {
        if (hostType === 'html') return deps
        return /^assets\/(campaign|live-save|restore-battle-checkpoint|analytics-client)-/.test(url)
          ? deps.filter(dep => dep !== url)
          : []
      },
    },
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
      localeModules(),
      isolateWorkerEntry(),
      retryChunkUrl(simulationEntry, 'defenses', '__SWARMOLISH_DEFENSE_CHUNK__'),
    ],
  },
})
