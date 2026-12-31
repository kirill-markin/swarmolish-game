import { projection } from '../src/world-core.ts'

type Profile = { left: number, right: number, offset: (x: number) => number }
type Band = [row: number, ...parts: Profile[]]

// Measurements on the 420 × 390 source cells. Move each horizontal edge to the
// diamond, sharing the adjustment between its two ends. A single edge has one zero run.
function faces(left: number, corner: number, right: number, leftDepth: number, rightDepth: number): Profile {
  const a = (corner - left) * projection - leftDepth
  const b = (right - corner) * projection - rightDepth
  const center = (Math.max(0, a, b) + Math.min(0, a, b)) / 2
  return { left, right, offset: x => {
    if (x === corner) return center
    return center - (x < corner ? a * (corner - x) / (corner - left) : b * (x - corner) / (right - corner))
  } }
}

// The front half of a circular tower or curtain wall. The gate stays level.
function arc(center: number, radius: number, depth: number): Profile {
  return { left: center - radius, right: center + radius, offset: x => {
    const d = (x - center) / radius
    return (radius * projection - depth) * (Math.sqrt(1 - d * d) - .5)
  } }
}

function move(p: Profile, dy: number): Profile {
  return { ...p, offset: x => p.offset(x) + dy }
}

function offset(x: number, parts: Profile[]) {
  if (!parts.length) return 0
  let last = parts[0]
  if (x <= last.left) return last.offset(last.left)
  for (const p of parts) {
    if (x < p.left) {
      const t = (x - last.right) / (p.left - last.right)
      return last.offset(last.right) * (1 - t) + p.offset(p.left) * t
    }
    if (x <= p.right) return p.offset(x)
    last = p
  }
  return last.offset(last.right)
}

// Each band separates neighboring buildings or features. Interpolate only vertically
// between bands to preserve upright walls. Empty bands anchor details such as the clock.
const humans: Band[][] = [
  [[26, faces(156, 156, 284, 0, 51)], [78, faces(156, 156, 284, 0, 51)], [154, faces(84, 224, 351, 27, 44)],
    [252, faces(84, 217, 342, 34, 41)], [324, faces(53, 223, 395, 57, 78)]],
  [[90], [143, faces(91, 91, 199, 0, 34), faces(258, 258, 325, 0, 22)],
    [229, move(faces(48, 150, 208, 17, 24), -10), move(faces(224, 316, 398, 18, 30), 7)],
    [333, move(faces(48, 150, 208, 22, 29), -14), move(faces(224, 316, 398, 19, 40), 9)]],
  [[104], [127, faces(183, 183, 271, 0, 26)], [161], [215],
    [245, move(faces(44, 99, 120, 10, 8), -9), faces(134, 244, 314, 12, 31)],
    [326, move(faces(44, 99, 111, 13, 7), -16), faces(129, 244, 257, 22, 8), move(faces(281, 335, 379, 12, 21), 17)]],
  [[130], [179, faces(229, 229, 303, 0, 24)], [239, faces(93, 93, 141, 0, 12), faces(278, 278, 333, 0, 21)],
    [324, faces(54, 138, 138, 22, 0), faces(261, 303, 368, 9, 33)]],
  [[75], [121, faces(150, 225, 273, 10, 15)], [219, faces(163, 222, 258, 9, 14)],
    [331, faces(103, 210, 320, 30, 43)]],
  [[47], [90, faces(131, 247, 305, 10, 26)],
    [156, arc(77, 46, 13), arc(336, 46, 13)], [312, arc(77, 46, 17), arc(336, 46, 18)]],
  [[55], [94, faces(70, 120, 149, 4, 17), faces(310, 357, 392, 6, 22)],
    [182, faces(36, 90, 114, 5, 14), faces(284, 338, 366, 5, 15)],
    [321, faces(39, 93, 118, 4, 14), faces(281, 340, 403, 3, 37)]],
  [[27], [64, faces(163, 244, 292, 8, 24)], [165, faces(119, 252, 319, 11, 25)],
    [274, faces(120, 258, 377, 19, 56)], [343, faces(126, 194, 224, 11, 15)]],
  [[83], [161, arc(138, 24, 6), arc(204, 30, 7), arc(282, 24, 6)], [235],
    [324, faces(76, 134, 134, 24, 0), faces(293, 293, 346, 0, 24)]],
  [[35], [99, arc(218, 43, 4)], [167], [267, arc(215, 164, 64)], [328, arc(215, 178, 62)]],
]
const demons: Band[][] = [
  [[50], [90, faces(132, 132, 241, 0, 13)], [186, faces(69, 217, 356, 16, 29)],
    [267, faces(64, 201, 351, 34, 44)], [325, move(faces(43, 115, 115, 29, 0), -5), faces(239, 239, 385, 0, 60)]],
  [[86, faces(128, 128, 240, 0, 60)], [186, move(faces(62, 181, 259, 13, 43), -14), move(faces(272, 272, 345, 0, 9), 8)],
    [284, move(faces(58, 174, 190, 5, 9), -17), move(faces(212, 278, 392, 15, 59), 8)]],
  [[115, arc(214, 27, 8)], [192, faces(129, 222, 306, 24, 23)],
    [288, move(faces(31, 83, 92, 9, 4), -15), faces(112, 222, 285, 22, 24), move(faces(306, 332, 389, 11, 17), 8)]],
  [[209], [286, faces(87, 136, 136, 13, 0), faces(282, 282, 337, 0, 15)], [337, arc(210, 166, 54)]],
  [[48], [95, faces(150, 150, 225, 0, 27)], [173, faces(103, 196, 256, 12, 23)],
    [231, faces(103, 196, 256, 12, 23)], [337, faces(113, 197, 264, 17, 23)]],
  [[79], [122, faces(140, 211, 281, 22, 24)], [186, faces(40, 85, 123, 8, 11), faces(298, 336, 379, 11, 10)],
    [248], [328, faces(14, 64, 64, 21, 0), faces(357, 357, 402, 0, 19)]],
  [[85], [165, faces(70, 116, 144, 7, 12), faces(282, 331, 359, 5, 15)], [230],
    [314, arc(211, 194, 57)]],
  [[146], [212, faces(56, 90, 111, 6, 8), faces(310, 329, 367, 6, 12)], [319, arc(209, 195, 43)]],
  [[210], [328, arc(211, 163, 39)]],
  [[157], [227, arc(214, 119, 30)], [319, arc(214, 191, 55)]],
]

export function projectSettlements(source: Buffer): Buffer {
  const input = new Uint32Array(source.buffer, source.byteOffset, source.length / 4)
  const result = new Uint32Array(input.length)
  const width = 420, height = 390, stride = width * 10
  for (const [i, bands] of [...humans, ...demons].entries()) {
    const start = i % 10 * width + Math.floor(i / 10) * height * stride
    const rows: Band[] = [...bands, [height]]
    for (let x = 0; x < width; x++) {
      let top = 0, shift = 0
      for (const [bottom, ...parts] of rows) {
        const next = bottom === height ? shift : offset(x, parts)
        if (bottom - top <= next - shift) throw new RangeError(`Folded settlement ${i} at column ${x}`)
        for (let y = top; y < bottom; y++) {
          const row = y - Math.round(shift + (next - shift) * (y - top) / (bottom - top))
          if (row < 0 || row >= height) continue
          const pixel = input[start + row * stride + x]
          if ((y < 3 || y >= height - 3) && pixel) throw new RangeError(`Clipped settlement ${i} at column ${x}`)
          result[start + y * stride + x] = pixel
        }
        top = bottom
        shift = next
      }
    }
  }
  return Buffer.from(result.buffer)
}
