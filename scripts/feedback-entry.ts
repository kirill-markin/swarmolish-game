import type { Plugin } from 'vite'

export const feedbackChunk = /^assets\/feedback-[\w-]{8}\.js$/

// Loading the error form must not depend on the game entry module running.
export function feedbackEntry(): Plugin {
  return {
    name: 'feedback-entry',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(html, { bundle }) {
        const entry = Object.keys(bundle ?? {}).find(name => feedbackChunk.test(name))
        if (!entry) throw new Error('Missing feedback entry point')
        const marker = '/* load-error-form */'
        if (!html.includes(marker)) throw new Error('Missing error form placeholder')
        return html.replace(marker, `import('./${entry}').catch(console.warn)`)
      },
    },
  }
}
