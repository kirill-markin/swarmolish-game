export const formatNumber = new Intl.NumberFormat('en').format
export const formatDate = (epochMs: number): string => new Date(epochMs).toLocaleString('en')
export const formatShortcut = (key: string | null): string | null => key === 'Escape' ? 'Esc' : key
