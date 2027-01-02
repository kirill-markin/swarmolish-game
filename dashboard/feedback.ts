import { feedbackStatus, type FeedbackStatus } from '../worker/feedback-status.ts'
import { reportId, statusRequest } from './reports.ts'

export interface ReviewService {
  setStatus(id: string, status: FeedbackStatus): Promise<boolean>
}

export async function review(request: Request, service: ReviewService) {
  const body = await statusRequest(request)
  const id = reportId(body.id)
  const status = feedbackStatus(body.status)
  if (!await service.setStatus(id, status)) {
    return Response.json({ error: 'Feedback no longer exists.' }, { status: 404 })
  }
  return Response.json({ id, status })
}
