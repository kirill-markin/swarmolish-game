export type Ranks = Readonly<Partial<Record<string, number>>>

export function rank(ranks: Ranks | undefined, key: string): number {
  return ranks?.[key] ?? 0
}
