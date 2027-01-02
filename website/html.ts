import { website } from '../src/platforms.ts'

export const siteName = 'Swarmolish'

export function escapeHtml(value: string): string {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
}

export function pageMetadata(path: string, title: string, description: string, page: { shareImage: string, shareImageAlt: string }): string {
  const url = escapeHtml(website + path)
  const name = escapeHtml(title)
  const summary = escapeHtml(description)
  const image = escapeHtml(page.shareImage)
  const alt = escapeHtml(page.shareImageAlt)
  return `<meta name="description" content="${summary}">
  <link rel="canonical" href="${url}">
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="${siteName}">
  <meta property="og:url" content="${url}">
  <meta property="og:title" content="${name}">
  <meta property="og:description" content="${summary}">
  <meta property="og:image" content="${image}">
  <meta property="og:image:type" content="image/jpeg">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:image:alt" content="${alt}">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${name}">
  <meta name="twitter:description" content="${summary}">
  <meta name="twitter:image" content="${image}">
  <meta name="twitter:image:alt" content="${alt}">`
}
