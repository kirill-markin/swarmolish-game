import { loadError } from './locale/en/loading.ts'
// A download or a ground that can be requested again.
export class LoadError extends Error {}

export function lazy<T>(name: string, load: () => Promise<T>): () => Promise<T> {
  let loading: Promise<T> | undefined
  return () => loading ??= load().catch(cause => {
    // Let the next request retry a failed download.
    loading = undefined
    throw new LoadError(loadError(name), { cause })
  })
}
