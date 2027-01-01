import { lazy } from '../lazy.ts'
import { catalogResource } from '../locale/en/loading.ts'
import spells from '../generated/overview-spells.webp.ts'
import detail from '../generated/overview-spells-detail.webp.ts'

async function decode(url: string) {
  const image = new Image()
  image.src = url
  await image.decode()
  return image
}

export const loadOverviewSpells = lazy(catalogResource, () => decode(spells))
export const loadOverviewDetail = lazy(catalogResource, () => decode(detail))
