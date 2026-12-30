import { bottomRows, contactInk, contactStrip } from './contact.ts'
import { pixels, random } from './pixels.ts'

// A small strip shared by every heading and every span in the worker.
function timbers() {
  const rand = random(481)
  const { box, canvas } = pixels(8 * 24, 152)
  const wood = ['#b86837', '#c47740', '#d38b4a', '#b96b3b', '#cc8046', '#d99452']
  for (let x = 0; x < canvas.width; x += 24) {
    box(x, 0, 24, 152, '#573137')
    box(x + 2, 1, 21, 150, wood[rand(wood.length)])
    box(x + 2, 2, 3, 148, '#f4b967')
    box(x + 20, 2, 3, 148, '#874431')
    for (let j = 0; j < 20; j++) {
      const y = 6 + rand(134)
      box(x + 4 + rand(15), y, 1 + rand(2), Math.min(146 - y, 4 + rand(24)), j % 3 ? '#702e243e' : '#ffda8470')
    }
    const split = 35 + rand(80)
    if (rand(3) === 0) {
      box(x + 2, split, 21, 3, '#743a2a')
      box(x + 2, split + 3, 18, 2, '#f9b960')
    }
    for (const y of [0, 129]) {
      box(x, y, 24, 23, '#52233845')
      box(x + 3, y + 9, 17, 5, '#71363280')
      box(x + 9, y + 8, 6, 6, '#532d34')
      box(x + 10, y + 8, 4, 3, '#ffce79')
    }
  }
  return canvas
}

function bollard() {
  const { canvas, box, oval } = pixels(32, 60)
  oval(16, 51, 15, 7, '#392238')
  box(2, 9, 29, 43, '#392238')
  box(5, 10, 22, 42, '#804031')
  box(6, 13, 9, 39, '#bc6235')
  box(7, 12, 4, 36, '#eb9847')
  box(21, 14, 5, 36, '#643030')
  for (const y of [20, 26]) {
    oval(16, y, 15, 6, '#442332')
    oval(16, y - 2, 15, 5, '#9d592f')
    oval(11, y - 2, 10, 4, '#eab45f')
    box(6, y - 4, 6, 2, '#ffe29a')
  }
  box(2, 41, 28, 8, '#392238')
  box(5, 42, 21, 4, '#685058')
  box(7, 42, 7, 3, '#998584')
  oval(16, 9, 16, 9, '#432436')
  oval(16, 8, 13, 6, '#ffcd79')
  oval(17, 8, 9, 4, '#b56436')
  oval(17, 8, 5, 2, '#ec9a52')
  return canvas
}

function piling() {
  const { canvas, ctx, box, oval } = pixels(32, 52)
  oval(16, 43, 11, 4, '#412439')
  box(5, 0, 22, 44, '#482737')
  box(8, 0, 12, 44, '#874434')
  box(8, 0, 4, 41, '#c57238')
  box(8, 36, 16, 4, '#502837')
  box(9, 36, 6, 2, '#996052')
  contactStrip(ctx, bottomRows(canvas), 0, 0, { thickness: 4, ink: contactInk }, () => true)
  return canvas
}

let wood: ReturnType<typeof makeWood> | undefined

function makeWood() {
  const boards = timbers()
  const grain = boards.getContext('2d')!.getImageData(0, 0, boards.width, boards.height).data
  return { boards, grain, post: bollard(), pier: piling() }
}

export function bridgeArt() {
  return wood ??= makeWood()
}

// Moat decks use the same timbers in fort coordinates as the gate turns.
export function moatTimbers(width: number) {
  const { boards, grain } = bridgeArt()
  return (u: number, v: number) => {
    const edge = Math.min(u, width - u)
    if (edge < 0 || v < -2.5) return 0x4b2a34
    if (edge < 4) return edge < 1 ? 0x894634 : edge < 2.4 ? 0xf6b866 : 0x582e34
    const x = Math.floor((v + 3) * 4)
    const y = Math.min(boards.height - 1, Math.floor((u - 4) * boards.height / (width - 8)))
    const i = (y * boards.width + x) * 4
    return grain[i] << 16 | grain[i + 1] << 8 | grain[i + 2]
  }
}

export function shadeMoat(image: ImageData, x: number, y: number, edge: number) {
  const k = (y * image.width + x) * 4
  const light = edge > -3 ? .55 : .74
  image.data[k] *= light
  image.data[k + 1] *= light
  image.data[k + 2] *= light + .12
}
