import { readFileSync } from 'node:fs'
import { readD1 } from './analytics-d1.ts'

const usage = 'npm run --silent analytics:query -- <report> or retention [day] [page], or pipe one SELECT on stdin'
const rowLimit = 1000

export function readQuery(input: string) {
  const sql = input.trim().replace(/;$/, '')
  if (!/^(SELECT|WITH)\b/i.test(sql) || /[;\0]/.test(sql)) throw new Error(usage)
  // A CTE must also be a valid subquery. The D1 Read token is the permission boundary.
  return `SELECT * FROM (\n${sql}\n) LIMIT ${rowLimit + 1}`
}

function positiveInteger(input: string) {
  if (!/^[1-9]\d*$/.test(input) || !Number.isSafeInteger(Number(input))) {
    throw new Error('Retention day and page must be positive safe integers')
  }
  return Number(input)
}

export function reportQuery([name, day, page, ...extra]: string[]) {
  if (!name || !/^[a-z-]+$/.test(name) || extra.length) throw new Error(usage)
  const params: string[] = []
  if (name === 'retention') {
    const offset = (positiveInteger(page ?? '1') - 1) * rowLimit
    if (!Number.isSafeInteger(offset)) throw new Error('Retention page offset is too large')
    params.push(String(positiveInteger(day ?? '1')), String(rowLimit), String(offset))
  } else if (day !== undefined) {
    throw new Error(usage)
  }
  const file = new URL(`../reports/${name}.sql`, import.meta.url)
  return { sql: readQuery(readFileSync(file, 'utf8')), params }
}

async function query(body: string) {
  const config = JSON.parse(readFileSync(new URL('../wrangler.jsonc', import.meta.url), 'utf8'))
  const binding = config.d1_databases?.find((db: { binding: string }) => db.binding === 'ANALYTICS')
  const id = process.env.SWARMOLISH_D1_DATABASE_ID || binding?.database_id
  const rows = await readD1(process.env.CLOUDFLARE_ACCOUNT_ID, id, process.env.SWARMOLISH_D1_READ_TOKEN, body)
  if (rows.length > rowLimit) throw new Error(`Over ${rowLimit} rows. Narrow or aggregate the query.`)
  return rows
}

if (import.meta.main) {
  const args = process.argv.slice(2)
  if (!args.length && process.stdin.isTTY) throw new Error(usage)
  const request = args.length ? reportQuery(args) : { sql: readQuery(readFileSync(0, 'utf8')), params: [] }
  console.log(JSON.stringify(await query(JSON.stringify(request)), null, 2))
}
