export { workerJob } from '../../content/races.ts'

export const unitName = (unit: Readonly<{ contentId: number, name: string }>): string => unit.name
