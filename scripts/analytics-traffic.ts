import { readTraffic } from '../dashboard/traffic.ts'

if (import.meta.main) {
  const params = new URLSearchParams()
  for (const date of process.argv.slice(2)) params.append('date', date)
  const { SWARMOLISH_ZONE_ID, SWARMOLISH_ZONE_READ_TOKEN } = process.env
  const report = await readTraffic(params, { SWARMOLISH_ZONE_ID, SWARMOLISH_ZONE_READ_TOKEN })
  console.log(JSON.stringify(report, null, 2))
}
