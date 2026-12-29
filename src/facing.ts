export const directions = 16
const sector = 2 * Math.PI / directions

export function direction(angle: number): number {
  return (Math.round(angle / sector) + directions) % directions
}

// Use the route before collision avoidance. Overlap adjacent sectors by half
// a pose so small changes around their boundary can't mirror the sprite.
export function marchAngle(previous: number, dx: number, dy: number): number {
  const angle = Math.atan2(dy, dx)
  const delta = Math.abs(angle - previous)
  if (Math.min(delta, 2 * Math.PI - delta) < sector * .75) return previous
  return Math.round(angle / sector) * sector
}
