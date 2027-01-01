export const formatNumber = new Intl.NumberFormat('en').format
export const formatDate = (epochMs: number): string => new Date(epochMs).toLocaleString('en')
