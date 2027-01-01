import { lazy } from '../lazy.ts'
import { catalogResource } from '../locale/en/loading.ts'
import spells from '../generated/overview-spells.webp.ts'

export const loadOverviewSpells = lazy(catalogResource, async () => {
  const image = new Image()
  image.src = spells
  await image.decode()
  return image
})
