export const website = 'https://swarmolish.com'

const portable = { packaged: true, analytics: false, feedback: false, saveFiles: true } as const
export const platforms = {
  dev: { ...portable, packaged: false },
  website: { ...portable, feedback: true, packaged: false, analytics: true, origins: [website] },
  itch: { ...portable, analytics: true, origins: ['https://html.itch.zone', 'https://html-classic.itch.zone'] },
  crazygames: portable,
  poki: portable,
  standalone: portable,
} as const

export type Platform = keyof typeof platforms
export type AnalyticsPlatform = { [K in Platform]: typeof platforms[K]['analytics'] extends true ? K : never }[Platform]

export function analyticsPlatform(origin: string): AnalyticsPlatform | undefined {
  for (const key of Object.keys(platforms) as Platform[]) {
    const target = platforms[key]
    if (target.analytics && target.origins.some(url => url === origin)) return key as AnalyticsPlatform
  }
}
