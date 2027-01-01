// Axle centers in the original ready cells, before resizing or mirroring.
// The front and rear views expose the iron tires instead of the spokes.
const ram = [
  [[94, 184], [162, 184]], [[75, 159], [116, 183]],
  [[79, 183], [176, 183]], [[79, 182], [176, 182]], [[141, 183], [186, 159]],
]
const catapult = [
  [[106, 207], [184, 207]], [[87, 188], [127, 208]],
  [[90, 206], [195, 206]], [[90, 203], [199, 203]], [[172, 203], [208, 178]],
]

export function turnWheels(ctx: OffscreenCanvasRenderingContext2D, image: OffscreenCanvas, ready: number,
  index: number, batteringRam: boolean, frame: number) {
  const scale = image.height / (batteringRam ? 256 : 288)
  const axles = (batteringRam ? ram : catapult)[index]
  for (const [cx, cy] of axles) {
    const x = cx * scale, y = cy * scale
    if (index === 2 || index === 3) {
      // The visible rim rolls down toward the ground when travelling south.
      // Keep the bevel fixed in the light as each raised joint passes through.
      const direction = index === 2 ? 1 : -1
      const radius = scale * (batteringRam ? 18 : 20)
      const half = scale * (batteringRam ? 4 : 5)
      for (let i = 0; i < 3; i++) {
        const angle = ((i + direction * frame / 4 + 3) % 3 / 3 - .5) * Math.PI
        const row = Math.round(y + radius * Math.sin(angle))
        const h = Math.max(1, Math.round(2 * scale * Math.cos(angle)))
        const left = Math.round(x - half), width = Math.round(x + half) - left
        ctx.fillStyle = '#211829'
        ctx.fillRect(left, row, width, h)
        ctx.fillStyle = angle < 0 ? '#ada1ae' : '#6b566d'
        ctx.fillRect(left, row - h, width, h)
      }
    } else {
      // Rotate the drawn spokes in their own plane. Eight spokes make a
      // four-step cycle cover 45 degrees. Leave the axle and tire in place.
      const slope = index === 0 ? 0 : index === 1 ? .5 : -.5
      const radius = scale * (batteringRam ? 12 : 14)
      ctx.save()
      ctx.translate(x, y)
      ctx.transform(slope ? Math.SQRT1_2 : 1, slope * Math.SQRT1_2, 0, 1, 0, 0)
      ctx.beginPath()
      ctx.arc(0, 0, radius, 0, Math.PI * 2)
      ctx.arc(0, 0, radius * .28, 0, Math.PI * 2, true)
      ctx.clip()
      ctx.rotate(frame * Math.PI / 16)
      ctx.transform(slope ? Math.SQRT2 : 1, -slope, 0, 1, 0, 0)
      ctx.drawImage(image, -ready * image.height - x, -y)
      ctx.restore()
    }
  }
}
