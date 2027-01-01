import { analyticsRequest } from './analytics-request.ts'
import { warnIfNearlyFull } from '../worker/analytics-storage.ts'

export async function readD1(account: string | undefined, id: string, token: string | undefined, body: string): Promise<Record<string, string | number | null>[]> {
  if (!account || !/^[a-f0-9]{32}$/i.test(account)) throw new Error('Set CLOUDFLARE_ACCOUNT_ID')
  if (typeof id !== 'string' || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id)) {
    throw new Error('Set SWARMOLISH_D1_DATABASE_ID or configure the ANALYTICS binding')
  }
  if (!token) throw new Error('Set SWARMOLISH_D1_READ_TOKEN with only D1 Read access')
  const url = `https://api.cloudflare.com/client/v4/accounts/${account}/d1/database/${id}/query`
  const data = await analyticsRequest('D1', url, token, body)
  const result = data?.result?.[0]
  if (data?.success !== true || !Array.isArray(data.result) || data.result.length !== 1 ||
      result?.success !== true || !Array.isArray(result.results)) {
    throw new Error('D1 query failed: ' + (data?.errors?.[0]?.message ?? 'invalid result'))
  }
  if (typeof result.meta?.size_after === 'number') warnIfNearlyFull(result.meta.size_after)
  return result.results
}
