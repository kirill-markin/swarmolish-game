import type { Accent } from './ambient-patches.ts'

function patch(accent: Accent) {
  const { kind, hash } = accent
  if ('pose' in accent) {
    const { width, height, changes } = accent.pose
    const image = new ImageData(width, height)
    const data = new Uint32Array(image.data.buffer)
    for (let i = 0; i < changes.length; i += 2) data[changes[i]] = changes[i + 1]
    const node = document.createElement('canvas')
    node.width = image.width
    node.height = image.height
    node.getContext('2d')!.putImageData(image, 0, 0)
    return node
  }
  const node = document.createElement('i')
  const ink = (width: number, height: number, fill: string, shadow: string) => {
    Object.assign(node.style, { width: width + 'px', height: height + 'px', background: fill, boxShadow: shadow })
  }
  switch (kind) {
    case 'wave':
      ink(5 + (hash >>> 8) % 5, 1, '#ffffed', '-4px 1px #b8ffefcc, 1px 1px #adffff80, 5px -1px #e3fff5b0, 9px 2px #adf9fa88')
      break
    case 'foam':
      ink(7, 2, '#ffffed', '-4px 1px #ffffffc0, 5px -1px #d5fff2, 1px 2px #cafffb88')
      break
    case 'snow':
      ink(1, 1, '#ffffff', '0 1px white, 0 -1px white, 1px 0 white, -1px 0 white, 2px 0 white, -2px 0 white, 0 2px #adc4e7')
      break
    case 'spark':
      ink(2, 2, '#ffdc72', '0 1px #f75526, -2px 3px #ff903585')
      break
    case 'coal':
      ink(5, 2, '#fff9ae', '3px -1px #ffca65, -3px 1px #ff9437')
      break
    case 'dust':
      ink(4, 1, '#ffe4b2', '-4px 1px #ffdcadbd, 5px -1px #ffdfb588, 8px 1px #ffdda87a')
      break
    case 'bubble':
      ink(4, 1, '#d7f0c4', '-3px 1px #bcdda7aa, 3px 1px #add4b1, 0 3px #567564')
      break
    case 'glint': ink(2, 1, accent.color, '')
  }
  return node
}

export function animateAccent(layer: HTMLElement, accent: Accent, x: number, y: number, step: number) {
  const { kind, hash } = accent
  const node = patch(accent)
  Object.assign(node.style, { position: 'absolute', pointerEvents: 'none', zIndex: '1', transformOrigin: '0 0',
    left: x + 'px', top: y + 'px', opacity: '0' })
  layer.append(node)
  const base = 'scale(' + step + ')'
  const move = (dx: number, dy: number) => base + ' translate(' + dx + 'px,' + dy + 'px)'
  const drift = kind === 'wave' ? move(8, 0) : kind === 'foam' ? move(-3, 2)
    : kind === 'spark' ? move(4, -16) : kind === 'dust' ? move(16, -3) : kind === 'bubble' ? move(0, -3) : base
  const peak = kind === 'dust' ? .53 : kind === 'glint' ? .64 : kind === 'coal' ? .84 : 1
  const breeze = kind === 'crown' || kind === 'grass'
  const water = kind === 'wave' || kind === 'foam'
  const frames = breeze ? [
    { opacity: 0 }, { opacity: 1, offset: .24 }, { opacity: 1, offset: .32 }, { opacity: 0, offset: .53 },
    { opacity: .73, offset: .7 }, { opacity: 0, offset: .9 }, { opacity: 0 },
  ] : water ? [
    { opacity: 0, transform: base + ' scaleX(.35)' },
    { opacity: 1, transform: kind === 'wave' ? move(3, 0) : move(-1, 1), offset: .26 },
    { opacity: .55, offset: .46 }, { opacity: .88, offset: .56 },
    { opacity: 0, transform: drift + ' scaleX(.55)', offset: .79 }, { opacity: 0, transform: drift },
  ] : [
    { opacity: 0, transform: base }, { opacity: peak, offset: .23 },
    { opacity: 0, transform: drift, offset: .7 }, { opacity: 0, transform: drift },
  ]
  node.style.transform = base
  const duration = (breeze ? 2900 : water ? 1650 : 2500) + hash % 1350
  const pulse = node.animate(frames, { duration, easing: 'steps(28)', iterations: Infinity })
  pulse.startTime = -(hash >>> 12)
  return { node, pulse }
}
