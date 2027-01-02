import { website } from '../src/platforms.ts'
import { hash } from './art-cdn.ts'

// Keep the date with the deployed content, even in a shallow checkout or after a rollback.
export function sitemap(pages: { path: string, html: string }[], previous: string, today: string): string {
  const dates = new Map<string, string>()
  for (const [, date, digest] of previous.matchAll(/<lastmod>(\d{4}-\d{2}-\d{2})<\/lastmod><!--([a-f0-9]{64})-->/g)) {
    dates.set(digest, date)
  }
  if (previous && (!previous.includes('<urlset ') || dates.size !== previous.split('<lastmod>').length - 1)) {
    throw new Error('Cannot read page modification dates from the deployed sitemap')
  }
  const urls = pages.map(({ path, html }) => {
    // Vite changes the bundle names on unrelated releases. Keep JSON-LD, text, media and links.
    const content = html.replaceAll(/<script(?! type="application\/ld\+json")[^>]*>[\s\S]*?<\/script>|<link rel="(?:modulepreload|stylesheet)"[^>]*>/g, '')
    const digest = hash(Buffer.from(path + '\n' + content))
    const date = dates.get(digest) ?? today
    return `  <url><loc>${website}${path}</loc><lastmod>${date}</lastmod><!--${digest}--></url>`
  })
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.join('\n')}
</urlset>\n`
}
