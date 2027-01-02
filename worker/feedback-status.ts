import type { FeedbackEnv } from './feedback.ts'

export type FeedbackStatus = 'open' | 'reviewed'

export function feedbackStatus(value: unknown): FeedbackStatus {
  if (value !== 'open' && value !== 'reviewed') throw new RangeError('Choose Open or Reviewed.')
  return value
}

export async function setFeedbackStatus(db: NonNullable<FeedbackEnv['ANALYTICS']>, id: string, status: FeedbackStatus) {
  const { meta } = await db.prepare('UPDATE feedback SET status = ? WHERE id = ?')
    .bind(feedbackStatus(status), id).run()
  return meta.changes === 1
}
