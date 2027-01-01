import type { Plugin } from 'vite'

// Loading the error form must not depend on the game entry module running.
export function feedbackEntry(): Plugin {
  return {
    name: 'feedback-entry',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(_, { bundle }) {
        const entry = Object.keys(bundle ?? {}).find(name => /^assets\/feedback-[\w-]{8}\.js$/.test(name))
        if (!entry) throw new Error('Missing feedback entry point')
        return [{
          tag: 'script', injectTo: 'body',
          children: `{
const error=document.querySelector('#error')
const load=()=>import('./${entry}').catch(console.warn)
if(error.hidden){
  const observer=new MutationObserver(()=>{observer.disconnect();load()})
  observer.observe(error,{attributeFilter:['hidden']})
}else load()
}`,
        }]
      },
    },
  }
}
