import { privacyPolicy } from '../src/locale/en/legal.ts'
import { privacy } from '../src/locale/en/landing.ts'
import page from '../src/locale/en/page.json'
import { bestiary } from './bestiary.ts'
import { escapeHtml, pageMetadata } from './html.ts'
import { footer, header, landing } from './landing.ts'

export async function render(lang: string, script: string, style: string) {
  const policy = {
    path: '/privacy', title: privacy, description: privacy + ' · Swarmolish',
    body: `<main class="site-width privacy"><h1>${privacy}</h1>${privacyPolicy.replaceAll(/<(\/?)h3>/g, '<$1h2>')}</main>`,
  }
  const pages = [landing(), policy, ...await bestiary()]
  return pages.map(({ path, title, description, body }) => {
    const name = path === '/' ? title : title + ' · Swarmolish'
    const html = `<!doctype html>
<html lang="${lang}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="theme-color" content="#302734">
  <title>${escapeHtml(name)}</title>
  ${pageMetadata(path, name, description, page)}
  <link rel="icon" href="/favicon.svg" type="image/svg+xml">
  <link rel="stylesheet" href="/${style}">
  <script type="module" src="/${script}"></script>
</head>
<body>${header(path)}${body}${footer()}</body>
</html>`
    return { path, html }
  })
}
