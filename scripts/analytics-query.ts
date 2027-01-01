import { readFileSync } from 'node:fs'
import { setTimeout } from 'node:timers/promises'

const usage = 'npm run --silent analytics:query -- <report> [retention-day] or pipe one SELECT on stdin'
const rowLimit = 1000

export function readQuery(input: string) {
  const sql = input.trim().replace(/;$/, '')
  if (!/^(SELECT|WITH)\b/i.test(sql) || /[;\0]/.test(sql)) throw new Error(usage)
  // A CTE must also be a valid subquery. The D1 Read token is the permission boundary.
  return `SELECT * FROM (\n${sql}\n) LIMIT ${rowLimit + 1}`
}

export function reportQuery([name, day, ...extra]: string[]) {
  if (!name || !/^[a-z-]+$/.test(name) || extra.length) throw new Error(usage)
  if (day !== undefined && (name !== 'retention' || !/^[1-9]\d?$/.test(day) || Number(day) > 89)) {
    throw new Error('Only retention accepts an extra day, from 1 to 89')
  }
  const file = new URL(`../reports/${name}.sql`, import.meta.url)
  return { sql: readQuery(readFileSync(file, 'utf8')), params: name === 'retention' ? [day ?? '1'] : [] }
}

function databaseUrl() {
  const account = process.env.CLOUDFLARE_ACCOUNT_ID
  if (!account || !/^[a-f0-9]{32}$/i.test(account)) throw new Error('Set CLOUDFLARE_ACCOUNT_ID')
  const config = JSON.parse(readFileSync(new URL('../wrangler.jsonc', import.meta.url), 'utf8'))
  const binding = config.d1_databases?.find((db: { binding: string }) => db.binding === 'ANALYTICS')
  const id = process.env.SWARMOLISH_D1_DATABASE_ID || binding?.database_id
  if (typeof id !== 'string' || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id)) {
    throw new Error('Set SWARMOLISH_D1_DATABASE_ID or configure the ANALYTICS binding')
  }
  return `https://api.cloudflare.com/client/v4/accounts/${account}/d1/database/${id}/query`
}

async function query(body: string) {
  const token = process.env.SWARMOLISH_D1_READ_TOKEN
  if (!token) throw new Error('Set SWARMOLISH_D1_READ_TOKEN with only D1 Read access')
  const url = databaseUrl()
  for (let attempt = 1; ; attempt++) {
    let response: Response | undefined
    try {
      response = await fetch(url, {
        method: 'POST', redirect: 'error', body, signal: AbortSignal.timeout(30_000),
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      })
      if (response.status === 429 || response.status >= 500) throw new Error('D1 HTTP ' + response.status)
    } catch (error) {
      if (attempt === 3) throw error
      console.warn('Retrying D1 query', { attempt, status: response?.status })
      await setTimeout(1000 * attempt)
      continue
    }
    if (!response.ok) throw new Error(`D1 HTTP ${response.status}: ${(await response.text()).slice(0, 300)}`)
    const data = await response.json()
    const result = data?.result?.[0]
    if (data?.success !== true || !Array.isArray(data.result) || data.result.length !== 1 ||
        result?.success !== true || !Array.isArray(result.results)) {
      throw new Error('D1 query failed: ' + (data?.errors?.[0]?.message ?? 'invalid result'))
    }
    if (result.results.length > rowLimit) throw new Error(`Over ${rowLimit} rows. Narrow or aggregate the query.`)
    return result.results
  }
}

if (import.meta.main) {
  const args = process.argv.slice(2)
  if (!args.length && process.stdin.isTTY) throw new Error(usage)
  const request = args.length ? reportQuery(args) : { sql: readQuery(readFileSync(0, 'utf8')), params: [] }
  console.log(JSON.stringify(await query(JSON.stringify(request)), null, 2))
}
