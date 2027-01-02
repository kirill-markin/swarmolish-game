import { paintPose } from './ambient-pose.ts'
import type { Accent } from './ambient-patches.ts'

function patch(accent: Accent) {
  const { kind, hash } = accent
  if ('pose' in accent) {
    const { width, height, changes } = accent.pose
    const image = new ImageData(width, height)
    paintPose(new Uint32Array(image.data.buffer), changes)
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
      ink(7 + (hash >>> 8) % 5, 2, '#fffdeb', '-6px 1px #bcfff2cf, 2px 2px #70edde9c, 5px -1px #e2fff7d9, -3px 4px #80f5f69e')
      break
    case 'foam':
      ink(11, 3, '#ffffed', '-4px 1px #ffffffc0, 6px -1px #d5fff2, 1px 3px #79efdcb3')
      break
    case 'snow':
      ink(1, 1, '#ffffff', '0 1px white, 0 -1px white, 1px 0 white, -1px 0 white, 2px 0 white, -2px 0 white, 0 2px white, 0 -2px white, 3px 0 #f7fffe, -3px 0 #f7fffe, 0 3px #adc4e7')
      break
    case 'spark':
      ink(2, 3, '#ffe280', '0 1px #f75526, -2px 4px #ff9035ba, 3px 6px #ffbc54')
      break
    case 'coal':
      ink(8, 3, '#fffcbd', '4px -1px #ffca65, -4px 1px #ff9437, 1px 3px #ff641099')
      break
    case 'dust':
      ink(6, 2, '#ffe4b2', '-4px 1px #ffdcadbd, 5px -1px #ffdfb588, 8px 1px #ffdda87a')
      break
    case 'bubble':
      ink(6, 2, '#e6ffd9', '-4px 2px #bcdda7ca, 4px 2px #add4b1, 0 4px #82ab88')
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
  const drift = kind === 'wave' ? move(10, 0) : kind === 'foam' ? move(-4, 3)
    : kind === 'spark' ? move(6, -22) : kind === 'dust' ? move(19, -5) : kind === 'bubble' ? move(0, -6) : base
  const peak = kind === 'dust' ? .74 : kind === 'glint' ? .64 : 1
  const breeze = kind === 'crown' || kind === 'grass'
  const water = kind === 'wave' || kind === 'foam'
  const frames = accent.kind === 'surf' ? [
    { opacity: 0, transform: move(-accent.dx, -accent.dy) },
    { opacity: .76, offset: .19 },
    { opacity: 1, transform: base, offset: .54, easing: 'ease-in' },
    { opacity: .72, offset: .66 },
    { opacity: 0, transform: move(-accent.dx * .48, -accent.dy * .48), offset: .88 },
    { opacity: 0, transform: base },
  ] : breeze ? [
    { opacity: 0 }, { opacity: 1, offset: .18 }, { opacity: 1, offset: .34 }, { opacity: 0, offset: .52 },
    { opacity: .93, offset: .7 }, { opacity: 0, offset: .9 }, { opacity: 0 },
  ] : water ? [
    { opacity: 0, transform: base + ' scaleX(.35)' },
    { opacity: 1, transform: kind === 'wave' ? move(4, 0) : move(-2, 1), offset: .26 },
    { opacity: .65, offset: .46 }, { opacity: 1, offset: .61 },
    { opacity: 0, transform: drift + ' scaleX(.55)', offset: .79 }, { opacity: 0, transform: drift },
  ] : [
    { opacity: 0, transform: base }, { opacity: peak, offset: .23 },
    { opacity: 0, transform: drift, offset: .7 }, { opacity: 0, transform: drift },
  ]
  node.style.transform = base
  const duration = (kind === 'surf' ? 2300 : breeze ? 2100 : water ? 1250 : 1850) + hash % 1050
  const pulse = node.animate(frames, { duration, easing: 'steps(28)', iterations: Infinity })
  pulse.startTime = -(hash >>> 12)
  return { node, pulse }
}
