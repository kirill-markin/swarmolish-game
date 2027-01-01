export const website = 'https://swarmolish.com'
export const feedbackEndpoint = website + '/feedback'

const portable = { packaged: true, analytics: false, feedback: false, feedbackEmail: false, saveFiles: true } as const
export const platforms = {
  dev: { ...portable, packaged: false },
  website: { ...portable, feedback: true, feedbackEmail: true, packaged: false, analytics: true, origins: [website] },
  itch: { ...portable, feedback: true, analytics: true, origins: ['https://html.itch.zone', 'https://html-classic.itch.zone'] },
  crazygames: portable,
  poki: portable,
  standalone: portable,
} as const

export type Platform = keyof typeof platforms
type EnabledPlatform<C extends 'analytics' | 'feedback'> = { [K in Platform]: typeof platforms[K][C] extends true ? K : never }[Platform]
export type AnalyticsPlatform = EnabledPlatform<'analytics'>

function platformForOrigin<C extends 'analytics' | 'feedback'>(origin: string, capability: C) {
  for (const key of Object.keys(platforms) as Platform[]) {
    const target = platforms[key]
    if (target[capability] && 'origins' in target && target.origins.some(url => url === origin)) return key as EnabledPlatform<C>
  }
}

export function analyticsPlatform(origin: string) {
  return platformForOrigin(origin, 'analytics')
}

export function feedbackPlatform(origin: string) {
  return platformForOrigin(origin, 'feedback')
}
