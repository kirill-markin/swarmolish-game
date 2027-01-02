import { analyticsRequest } from './analytics-request.ts'

export const timestamp = (ms: number) => new Date(ms).toISOString().slice(0, 19) + 'Z'
export const windowFilter = 'datetime_geq: $start, datetime_lt: $end, requestSource: "eyeball"'
export const site = `${windowFilter}, clientRequestHttpHost: "swarmolish.com"`
export const get = `${site}, clientRequestHttpMethodName: "GET"`
const html = `${get}, edgeResponseContentTypeName: "html", edgeResponseStatus: 200`
export const rootHtml = `${html}, clientRequestPath: "/"`
export const playHtml = `${html}, clientRequestPath: "/play"`
export const bestiaryHtml = `${html}, clientRequestPath_like: "/bestiary/%"`

export async function zoneQuery(zone: string | undefined, token: string | undefined, query: string,
  range: { start: string, end: string }): Promise<unknown> {
  if (!zone || !/^[a-f0-9]{32}$/i.test(zone)) throw new Error('Set SWARMOLISH_ZONE_ID')
  if (!token) throw new Error('Set SWARMOLISH_ZONE_READ_TOKEN with only zone Analytics Read access')
  const body = JSON.stringify({ query, variables: { zone, ...range } })
  const result = await analyticsRequest('GraphQL', 'https://api.cloudflare.com/client/v4/graphql', token, body)
  if (result?.errors?.length) throw new Error('Cloudflare traffic query failed: ' + result.errors[0].message)
  return result?.data
}

export function singleZone(data: unknown): Record<string, unknown> {
  if (!data || typeof data !== 'object' || !('viewer' in data) || !data.viewer ||
      typeof data.viewer !== 'object' || !('zones' in data.viewer) ||
      !Array.isArray(data.viewer.zones) || data.viewer.zones.length !== 1 ||
      !data.viewer.zones[0] || typeof data.viewer.zones[0] !== 'object') {
    throw new Error('Expected one Cloudflare zone. Check SWARMOLISH_ZONE_ID and Analytics Read access.')
  }
  return data.viewer.zones[0]
}
