export type Report = {
  id: string
  title: string
  description: string
  dates?: string
  chart: string
  metrics: string[]
  group?: string
}

const first = 'First opening'
export const sections: Record<string, Report[]> = {
  Audience: [
    {
      id: 'sessions', title: 'Sessions',
      description: 'Each opening counts once, including reloads. Active time measures simulation time.',
      chart: 'Sessions by source', group: 'source',
      metrics: ['opens', 'ready', 'active_sessions', 'played_one_minute'],
    },
    {
      id: 'acquisition', title: 'Acquisition', dates: 'First non-imported opening',
      description: 'First observed sessions by source and campaign. Day 1 and day 7 returns use only mature cohorts.',
      chart: 'First visits by source', group: 'source',
      metrics: ['players', 'ready', 'drew_army', 'captured_settlement', 'played_one_minute'],
    },
    {
      id: 'engagement', title: 'Engagement', dates: 'Window end',
      description: 'Active play over the final 1, 7 and 30 days, excluding imports. Leave the end date blank for today.',
      chart: 'Rolling activity', metrics: ['active_players', 'active_sessions', 'avg_active_seconds'],
    },
    {
      id: 'retention', title: 'Retention', dates: 'First active day',
      description: 'Returns on the exact UTC day after first play. Includes D1, D7, D30 and an optional extra day. Only completed days count.',
      chart: 'Latest completed returns', metrics: ['retention_pct', 'retained', 'players'],
    },
    {
      id: 'drop-off', title: 'Drop-off',
      description: 'Last actions after 30 minutes without new events. Players can still return later.',
      chart: 'Sessions by last action', group: 'last_action', metrics: ['sessions', 'reopened', 'played_again'],
    },
  ],
  'First experience': [
    {
      id: 'first-five', title: 'First five minutes', dates: first,
      description: 'Players reaching each milestone per minute of their first fresh visit. Excludes visits less than five minutes old.',
      chart: 'Activity by minute', metrics: ['active_players', 'drew_army', 'completed_lesson', 'captured_settlement', 'with_errors'],
    },
    {
      id: 'onboarding', title: 'Onboarding', dates: first,
      description: 'Independent milestones reached in the first session of a new campaign. Players can reach them in any order.',
      chart: 'First session milestones',
      metrics: ['opened', 'ready', 'drew_army', 'destroyed_building', 'captured_settlement', 'opened_upgrades', 'bought_upgrade', 'completed_quest'],
    },
    {
      id: 'activation', title: 'Activation', dates: first,
      description: 'Players completing each step in order across reloads of their first fresh campaign.',
      chart: 'Activation funnel', metrics: ['opened', 'drew_army', 'captured_settlement', 'bought_upgrade', 'captured_another'],
    },
    {
      id: 'lessons', title: 'Lessons', dates: first,
      description: 'First fresh sessions by lesson. Starts, skips and completions may overlap.',
      chart: 'Tutorial progress', group: 'lesson', metrics: ['reached', 'started', 'skipped', 'last_observed'],
    },
  ],
  Gameplay: [
    {
      id: 'gameplay', title: 'Actions',
      description: 'Actions counts event rows per group. See occurrences for individual counters and strokes for brush activity.',
      chart: 'Action rows by event', group: 'event_type', metrics: ['actions'],
    },
    {
      id: 'attempts', title: 'Battle attempts', dates: 'First observation of attempt',
      description: 'Battle outcomes across reloads. Resumed battles without a recorded start appear separately in the table.',
      chart: 'Battles by site', group: 'site', metrics: ['attempts', 'victories', 'retreats', 'unfinished', 'retries'],
    },
    {
      id: 'combat', title: 'Combat',
      description: 'Cumulative combat counters by action and unit or building. Different counters measure different quantities.',
      chart: 'Combat totals', group: 'counter', metrics: ['total'],
    },
    {
      id: 'last-state', title: 'Last state',
      description: 'Latest available snapshot per measured session. Some sessions may still be open.',
      chart: 'Last screen observed', group: 'screen', metrics: ['sessions'],
    },
  ],
  Operations: [
    {
      id: 'builds', title: 'Builds',
      description: 'Startup, active play and errors by release, device and save status. Excludes imports.',
      chart: 'Sessions by build', group: 'game_version', metrics: ['opens', 'ready', 'active_sessions', 'with_errors'],
    },
    {
      id: 'health', title: 'Performance',
      description: 'Frame samples and game errors, including sessions missing their opening. FPS is weighted by elapsed time.',
      chart: 'Samples by build', group: 'game_version', metrics: ['samples', 'samples_below_30_fps', 'slow_frames'],
    },
    {
      id: 'delivery', title: 'Event delivery',
      description: 'Missing and repeated sequence numbers. Retries can close gaps, and a lost tail is undetectable.',
      chart: 'Delivery by build', group: 'game_version',
      metrics: ['sessions_with_gaps', 'missing_numbers', 'repeated_numbers', 'received_events'],
    },
    {
      id: 'audit', title: 'Data audit',
      description: 'Players and QA are shown separately. Review nonzero warnings and violations. Late arrivals can resolve warnings.',
      chart: 'Sessions and events', metrics: ['sessions', 'events', 'sequenced_sessions'],
    },
    {
      id: 'traffic', title: 'HTTP traffic', dates: 'One day or last 24 hours',
      description: 'Cloudflare requests can include tests and bots and may be sampled. They cannot measure players or consent decisions.',
      chart: 'Traffic by endpoint', metrics: ['requests', 'response_bytes'],
    },
  ],
}
