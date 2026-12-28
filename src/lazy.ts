export function lazy<T>(name: string, load: () => Promise<T>): () => Promise<T> {
  let loading: Promise<T> | undefined
  return () => loading ??= load().catch(cause => {
    // Let the next request retry a failed download.
    loading = undefined
    throw new Error(`Cannot load the ${name}. Check your connection and reload the page.`, { cause })
  })
}
