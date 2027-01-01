import { setTimeout } from 'node:timers/promises'

export async function analyticsRequest(service: 'D1' | 'GraphQL', url: string, token: string, body: string) {
  for (let attempt = 1; ; attempt++) {
    let response: Response | undefined
    try {
      response = await fetch(url, {
        method: 'POST', redirect: 'error', body, signal: AbortSignal.timeout(30_000),
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      })
      if (response.status === 429 || response.status >= 500) throw new Error(service + ' HTTP ' + response.status)
    } catch (error) {
      if (attempt === 3) throw error
      console.warn('Retrying analytics query', { service, attempt, status: response?.status })
      await setTimeout(1000 * attempt)
      continue
    }
    if (!response.ok) throw new Error(`${service} HTTP ${response.status}: ${(await response.text()).slice(0, 300)}`)
    return response.json()
  }
}
