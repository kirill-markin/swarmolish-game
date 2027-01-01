export function device() {
  if (matchMedia('(pointer: coarse)').matches) return Math.min(screen.width, screen.height) >= 600 ? 'tablet' : 'mobile'
  return 'desktop'
}
