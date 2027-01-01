export const archivePrefix = 'releases/assets/'

const types = new Map([
  ['js', 'text/javascript'],
  ['css', 'text/css'],
  ['woff2', 'font/woff2'],
  ['webp', 'image/webp'],
  ['mp3', 'audio/mpeg'],
])

export function archiveAsset(filename: string): { key: string, type: string } | undefined {
  const match = /^[\w.-]+-[\w-]{8}\.([a-z0-9]+)$/.exec(filename)
  const type = match && types.get(match[1])
  if (type) return { key: archivePrefix + filename, type }
}
