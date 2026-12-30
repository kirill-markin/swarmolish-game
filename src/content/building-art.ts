export const authoredSites = [
  'hut', 'manor', 'abbey', 'house', 'mill', 'watchtower', 'barracks', 'hospital', 'workshop', 'arsenal',
  'stables', 'aviary', 'menagerie', 'bombard',
] as const
export const civilianSites = ['market', 'inn', 'bakery', 'granary', 'smithy', 'chapel', 'cottage', 'lodge'] as const
export type CivilianSite = typeof civilianSites[number]
export const siteRecipes = [...authoredSites, ...civilianSites] as const
export type SiteRecipe = typeof siteRecipes[number]
