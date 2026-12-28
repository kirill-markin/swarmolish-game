export const siteRecipes = [
  'hut', 'manor', 'abbey', 'house', 'mill', 'watchtower', 'barracks', 'hospital', 'workshop', 'arsenal',
  'stables', 'aviary', 'menagerie', 'bombard',
] as const
export type SiteRecipe = typeof siteRecipes[number]
