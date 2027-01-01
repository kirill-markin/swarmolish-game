export function placeGuard(ctx: OffscreenCanvasRenderingContext2D, face: number,
  { canvas: guard, feet }: { canvas: OffscreenCanvas, feet: number }) {
  const sign = face % 2 ? -1 : 1
  const rear = face >= 2
  // The entire near wall is in front of the guard, including the outline of each stake.
  ctx.globalCompositeOperation = rear ? 'source-over' : 'destination-over'
  const x = (ctx.canvas.width - guard.width) / 2 + sign * (rear ? -8 : 16)
  const y = (rear ? 166 : 144) - feet
  ctx.drawImage(guard, x, y)
}
