import { InvalidCampaignSave, UnsupportedCampaignSave } from './campaign-codec.ts'
import { checkSave } from './save-file-check.ts'
import { decodeSave } from './save-file-codec.ts'

self.onmessage = async ({ data }: MessageEvent<Blob>) => {
  try {
    const save = await decodeSave(data)
    checkSave(save)
    self.postMessage(save)
  } catch (error) {
    const unsupported = error instanceof UnsupportedCampaignSave
    const message = error instanceof InvalidCampaignSave || unsupported ? error.message : 'The saved battle could not be restored.'
    console.warn('Cannot validate save file.', { error })
    self.postMessage({ message, unsupported })
  }
}
