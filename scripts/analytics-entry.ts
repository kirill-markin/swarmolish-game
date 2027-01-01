import type { Plugin } from 'vite'

// The game entry may fail to load or evaluate. Fetch the collector only on failure.
export function analyticsEntry(): Plugin {
  return {
    name: 'analytics-entry',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(_, { bundle }) {
        const client = Object.values(bundle ?? {}).find(chunk => /^assets\/analytics-client-[\w-]+\.js$/.test(chunk.fileName))
        if (client?.type !== 'chunk' || !client.exports.includes('connect')) throw new Error('Missing analytics entry point')
        return [{
          tag: 'script', injectTo: 'head-prepend',
          children: `{
const entry=window.swarmEntry=new AbortController()
const fail=e=>{
  if(e.target!==window&&!(e.target instanceof HTMLScriptElement&&e.target.type==='module'))return
  entry.abort()
  import('./${client.fileName}').then(m=>m.connect(e)).catch(console.warn)
}
for(const type of ['error','unhandledrejection'])addEventListener(type,fail,{capture:true,signal:entry.signal})
}`,
        }]
      },
    },
  }
}
