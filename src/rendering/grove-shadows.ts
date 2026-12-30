// Project each canopy once, keeping holes between branches. Each run is a
// root-relative row, left edge, exclusive right edge and darkness.
export function groveShadow(sheet: ImageData, origin: number, w: number, h: number, anchor: number) {
  const { data, width } = sheet
  const runs: number[] = []
  const right = Math.ceil(w * .42 + h * .38)
  for (let y = -Math.ceil(w * .09); y < Math.ceil(h * .31); y++) {
    let start = 0, last = 0
    for (let x = -Math.ceil(w * .44); x <= right; x++) {
      const i = Math.floor(.96 * x - 1.52 * y + w / 2)
      const j = Math.floor(-.56 * x - 3.28 * y + anchor)
      const solid = x < right && i >= 0 && i < w && j >= 0 && j < h && data[(origin + j * width + i) * 4 + 3] >= 128
      const shade = solid ? j > anchor - h * .11 ? 2 : 1 : 0
      if (shade === last) continue
      if (last) runs.push(y, start, x, last)
      start = x
      last = shade
    }
  }
  return runs
}

export function groveMask(image: ImageData, depth: Float32Array) {
  const { width, height, data } = image
  const mask = new Uint8Array(width * height)
  function stamp(x: number, y: number, runs: number[], scale: number) {
    for (let p = 0; p < runs.length; p += 4) {
      const row = y + Math.round(runs[p] * scale)
      if (row < 0 || row >= height || scale < 1 && row === y + Math.round((runs[p] + 1) * scale)) continue
      const end = Math.min(width, x + Math.round(runs[p + 2] * scale))
      for (let i = Math.max(0, x + Math.round(runs[p + 1] * scale)); i < end; i++) {
        const k = row * width + i
        mask[k] = Math.max(mask[k], runs[p + 3])
      }
    }
  }
  function apply() {
    for (let k = 0; k < mask.length; k++) {
      if (!mask[k] || depth[k] !== -Infinity) continue
      const light = mask[k] === 2 ? .54 : .75
      data[k * 4] *= light
      data[k * 4 + 1] *= light
      data[k * 4 + 2] *= light + .12
    }
  }
  return { stamp, apply }
}
