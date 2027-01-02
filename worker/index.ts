import { WorkerEntrypoint } from 'cloudflare:workers'
import type { FeedbackEnv } from './feedback.ts'
import { setFeedbackStatus, type FeedbackStatus } from './feedback-status.ts'

export { default } from './archive.ts'

export class FeedbackReview extends WorkerEntrypoint<Required<Pick<FeedbackEnv, 'ANALYTICS'>>> {
  setStatus(id: string, status: FeedbackStatus) {
    return setFeedbackStatus(this.env.ANALYTICS, id, status)
  }
}
