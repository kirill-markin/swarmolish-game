import { paintSurfaces } from './unit-surfaces.ts'
import { pixels } from '../src/rendering/pixels.ts'
import { reliefColumns, reliefSize, reliefTop, surfaceSize, surfaceTop } from '../src/rendering/macro-unit-layout.ts'

// Translucent planes keep the local ramp underneath, including reflected
// firelight and the change from light to shade across a bent limb.
export const panels = [
  'shell', 'mail', 'steel', 'brass', 'stone', 'timber',
  'drape', 'sleeve', 'boot', 'leather', 'straw', 'pinion',
  'muscle', 'knuckle', 'scale', 'membrane', 'talon', 'spine',
  'mane', 'coat', 'locks', 'cheek', 'brow', 'fold', 'fire',
] as const
export type Panel = typeof panels[number]

function carve(ctx: OffscreenCanvasRenderingContext2D, panel: Panel) {
  const dark = '#220f30', warm = '#702335', light = '#ffdda4', white = '#fff8e4', sky = '#b7ddff'
  // A tapered brush stroke between two cusps. Express both sides as
  // quadratic curves so the broken inner edge can have a different bow.
  function stroke(color: string, opacity: number, x: number, y: number, u: number, v: number,
    ex: number, ey: number, width: number) {
    const k = width * 2 / Math.hypot(ex - x, ey - y)
    ctx.fillStyle = color
    ctx.globalAlpha = opacity
    ctx.beginPath()
    ctx.moveTo(x,y)
    ctx.quadraticCurveTo(u,v,ex,ey)
    ctx.quadraticCurveTo(u - k * (ey - y),v + k * (ex - x),x,y)
    ctx.fill()
  }
  function dot(color: string, opacity: number, x: number, y: number, r: number) {
    ctx.fillStyle = color
    ctx.globalAlpha = opacity
    ctx.beginPath()
    ctx.arc(x,y,r,0,Math.PI*2)
    ctx.fill()
  }
  function seam(x: number, y: number, u: number, v: number, ex: number, ey: number, w: number) {
    stroke(dark,.58,x,y,u,v,ex,ey,w)
    stroke(white,.42,x,y+w,u,v+w,ex,ey+w,w*.63)
  }
  function rivet(x: number, y: number, r: number) {
    dot(white,.58,x,y+r*.24,r)
    dot(dark,.78,x,y,r)
    dot(light,.8,x,y,r*.76)
    dot(warm,.7,x+r*.15,y+r*.14,r*.55)
    dot(white,1,x-r*.22,y-r*.28,r*.34)
    dot(white,.86,x+r*.28,y+r*.35,r*.11)
  }
  function stitch(x: number, y: number) {
    dot(dark,.78,x,y,1.1)
    dot(dark,.76,x+2,y-3,1)
    stroke(warm,.82,x,y,x,y-3,x+2,y-3,1.65)
    stroke(light,.95,x-.4,y-.6,x,y-3,x+2,y-3.5,1.1)
    stroke(white,.93,x,y-1,x,y-2,x+1,y-3,.45)
  }
  function tuft(x: number, y: number, w: number, h: number) {
    stroke(dark,.48,x,y,x-w*.26,y+h*.63,x+w*.75,y+h,w*.71)
    stroke(light,.33,x,y,x-w*.13,y+h*.54,x+w*.71,y+h*.92,w*.61)
    stroke(white,.42,x,y+1,x,y+h*.38,x+w*.33,y+h*.64,w*.18)
    stroke(dark,.33,x+w*.38,y+h*.6,x+w*.16,y+h*.32,x+w*.34,y+h*.11,w*.09)
    stroke(light,.47,x+w*.73,y+h*.8,x+w*.31,y+h*.34,x+w*.75,y+h*.24,w*.13)
  }
  function scute(x: number, y: number, w: number, h: number) {
    stroke(dark,.63,x-w,y,x-w*.88,y+h*.73,x,y+h,w*.35)
    stroke(dark,.63,x,y+h,x+w*.99,y+h*.8,x+w,y,w*.45)
    stroke(light,.42,x-w,y,x-w*.48,y+h*.85,x,y+h*.89,-w*.22)
    stroke(white,.69,x-w*.82,y+h*.2,x-w*.73,y+h*.46,x-w*.31,y+h*.65,-w*.13)
    stroke(warm,.51,x+w*.81,y,x+w*.49,y+h*.45,x,y+h*.8,w*.3)
    stroke(light,.36,x-w*.12,y+h*.08,x-w*.23,y+h*.5,x,y+h*.73,-w*.21)
  }
  switch (panel) {
    case 'steel':
    case 'brass':
    case 'mail':
    case 'shell': {
      const gleam = panel === 'steel' ? sky : panel === 'shell' ? '#ffa39b' : light
      stroke(dark,.34,4,43,43,129,97,37,19)
      stroke(gleam,.49,9,47,19,4,78,11,18)
      stroke(white,.55,13,51,21,16,58,16,5)
      stroke(white,.82,21,34,25,26,34,24,2.2)
      stroke(gleam,.39,11,65,41,43,76,15,7)
      stroke(white,.5,20,61,44,47,55,36,1.4)
      if (panel === 'mail') {
        for (const [x,y,w] of [[22,15,15],[53,12,16],[83,18,14],[36,36,17],[69,35,16],[53,59,16]]) {
          scute(x,y,w,23)
          rivet(x,y+9,3)
        }
      } else if (panel === 'shell') {
        scute(48,11,35,58)
        scute(30,54,23,36)
        scute(75,47,20,34)
        seam(24,22,44,43,48,66,2)
        stroke(light,.55,44,38,53,47,49,60,4)
        seam(49,56,59,44,74,45,1.3)
        seam(65,46,70,42,71,35,.9)
      } else {
        const rise = panel === 'steel' ? 24 : -20
        const base = 51-rise*.33
        stroke(dark,.27,2,base-5,49,base+rise-5,98,base-18,14)
        seam(1,base-6,50,base+rise-6,99,base-19,2)
        seam(1,base+6,50,base+rise+6,99,base-7,1.8)
        for (const t of [.22,.54,.79]) rivet(t*100,base+2*rise*t*(1-t)-13*t*t,4.4)
        stroke(white,.75,33,base+rise*.44,38,base+rise*.44,46,base+rise*.38,1.4)
        seam(65,19,59,26,53,37,.9)
        seam(63,26,59,32,58,36,.5)
        stroke(gleam,.46,34,86,61,99,88,68,4)
      }
      break
    }
    case 'timber':
    case 'stone':
    case 'talon':
    case 'spine': {
      const wood = panel === 'timber', stone = panel === 'stone'
      stroke(dark,.4,66,3,111,53,56,99,22)
      stroke(white,.6,43,1,1,33,32,91,-12)
      stroke(white,.64,34,13,16,38,28,57,-3)
      if (wood) {
        for (const [x,bow] of [[12,8],[30,-7],[39,-18],[52,-35],[57,33],[67,25],[81,7]]) {
          stroke(dark,.47,x,12,x+bow,47,x-9,90,2)
          stroke(light,.42,x+2,18,x+bow,45,x-5,79,1.3)
        }
        for (const r of [12,7,3]) {
          stroke(dark,.66,50,49-r*1.6,50-r,50,49,52+r*1.6,2)
          stroke(light,.6,49,52+r*1.6,52+r,48,50,49-r*1.6,2)
        }
      } else if (stone) {
        seam(12,29,30,31,43,46,3)
        seam(43,46,51,46,64,43,1.8)
        seam(64,43,68,36,68,25,1.5)
        seam(43,46,41,63,52,79,2)
        stroke(white,.36,13,41,21,30,40,47,13)
        stroke(dark,.35,46,49,61,55,77,44,18)
        for (const [x,y] of [[37,58],[71,57],[33,54],[55,38],[76,54]]) dot(dark,.47,x,y,1.4)
      } else {
        const arc = panel === 'talon' ? 29 : -23
        for (const y of [23,27,51,76]) seam(8,y,48,y+arc,92,y-10,y===51?2.3:1.2)
        stroke(light,.53,52,8,36,42,51,94,-8)
        stroke(white,.78,48,24,40,44,47,69,-1.7)
        stroke(warm,.52,70,16,64,47,56,82,1.3)
        seam(57,48+arc*.5,55,43+arc*.5,62,37+arc*.5,1.1)
      }
      break
    }
    case 'drape':
    case 'sleeve':
    case 'boot':
    case 'leather':
    case 'fold':
    case 'straw': {
      const hide = panel === 'boot' || panel === 'leather'
      const folded = panel === 'fold' || panel === 'sleeve'
      const bow = panel === 'drape' || panel === 'boot' ? 32 : -18
      stroke(dark,.42,15,19,61,53,94,32,16)
      stroke(white,.24,16,17,53,47,87,28,8)
      stroke(dark,.3,7,65,47,98,87,57,11)
      stroke(light,.39,9,64,31,78,64,68,6)
      if (folded) {
        stroke(dark,.36,19,75,38,39,62,24,12)
        stroke(white,.38,24,63,41,36,57,28,4)
        stroke(dark,.27,45,70,71,36,85,41,8)
        stroke(white,.38,47,68,59,47,85,41,3)
        seam(38,59,40,54,49,47,1.1)
      } else {
        const bands = panel === 'straw' ? [19,32,45,58,71] : [44]
        for (const y of bands) {
          stroke(dark,.38,1,y-6,50,y+bow-6,99,y-14,12)
          seam(1,y-6,50,y+bow-6,99,y-14,1.7)
          seam(1,y+5,50,y+bow+5,99,y-3,1.9)
          for (let x=10; x<91; x+=6) {
            const t=x/100
            stitch(x,y+2*bow*t*(1-t)-8*t*t+1)
          }
        }
        if (hide) {
          rivet(32,44+bow*.44,5)
          seam(50,67,61,63,67,56,1)
          seam(51,71,59,70,63,65,.8)
        }
      }
      if (!hide) {
        for (let i=0;i<6;i++) {
          stroke(light,.52,23+i*3,40,29+i*3,46,30+i*3,52,.8)
          stroke(dark,.35,59+i*3,71,54+i*3,61,55+i*3,57,.8)
        }
      }
      break
    }
    case 'pinion':
    case 'coat':
    case 'locks':
    case 'mane': {
      const plume = panel === 'pinion', fur = panel === 'coat'
      stroke(dark,.28,18,22,89,37,57,96,23)
      stroke(white,.38,23,57,9,18,68,10,9)
      if (plume) {
        for(let i=0;i<10;i++) {
          const y=16+i*6
          stroke(dark,.46,48,y+13,21,y+6,14+i,y-8,3)
          stroke(white,.5,50,y+12,62,y,82,y-9,2.6)
        }
        seam(39,7,55,47,47,93,3)
      } else if (fur) {
        for (const [x,y,w,h] of [[17,25,14,32],[44,12,11,32],[56,24,14,35],[35,29,16,41],
          [18,50,8,21],[28,59,11,28],[51,56,11,34],[69,50,9,31],[75,30,8,20]]) tuft(x,y,w,h)
      } else {
        tuft(23,26,22,56)
        tuft(52,13,28,64)
        tuft(36,20,24,70)
        tuft(69,25,13,42)
        if (panel === 'locks') {
          seam(30,32,38,20,60,31,1.8)
          stroke(white,.38,31,38,46,27,58,36,4)
        }
      }
      break
    }
    case 'fire':
      stroke(warm,.55,10,46,57,110,93,35,17)
      stroke(light,.68,13,39,39,-4,68,24,12)
      stroke(white,.88,24,36,32,21,47,24,4)
      stroke(white,.62,30,57,65,84,77,39,5)
      dot(white,.87,54,30,2.1)
      break
    case 'membrane':
    case 'knuckle':
    case 'scale':
    case 'muscle': {
      stroke(dark,.35,12,49,53,115,91,36,17)
      stroke(light,.39,12,53,25,1,74,18,14)
      stroke(white,.6,23,34,29,24,44,23,3)
      if (panel === 'scale') {
        for (const [x,y,w,h] of [[15,18,13,27],[45,10,18,30],[78,19,16,25],[28,34,17,26],[63,32,18,29],
          [87,46,9,18],[45,54,18,28],[19,58,11,16],[72,56,12,21],[57,78,11,11]]) scute(x,y,w,h)
      } else if (panel === 'membrane') {
        for (const [x,y] of [[11,71],[31,89],[57,91],[86,69]]) {
          stroke(dark,.41,43,4,42,36,x,y,8)
          stroke(light,.45,43,4,41,35,x,y,2)
        }
        seam(46,45,53,56,63,57,1.2)
        seam(57,56,60,59,61,68,.8)
      } else if (panel === 'knuckle') {
        for (const [x,y] of [[28,53],[51,47],[76,54]]) {
          stroke(dark,.55,x-11,y+20,x-12,y-35,x+10,y,12)
          stroke(light,.44,x-9,y+8,x-7,y-20,x+9,y,8)
          stroke(white,.74,x-5,y-1,x-3,y-9,x+5,y-3,2)
          seam(x-6,y+9,x,y+13,x+6,y+8,1.2)
          seam(x-5,y+13,x,y+16,x+4,y+11,.7)
        }
      } else {
        stroke(dark,.4,16,68,55,61,73,18,10)
        stroke(light,.44,19,63,50,55,67,24,5)
        stroke(white,.52,29,58,42,52,49,43,1.6)
        stroke(dark,.35,41,78,60,54,88,49,5)
        stroke(light,.28,48,66,67,49,86,49,3)
        scute(35,32,7,9)
        scute(45,28,5,7)
        scute(66,63,7,8)
      }
      break
    }
    case 'brow':
    case 'cheek': {
      stroke(warm,.32,10,37,46,92,93,33,17)
      stroke(light,.44,11,38,41,80,89,34,6)
      stroke(white,.56,22,31,24,22,49,25,5)
      if (panel === 'brow') {
        seam(14,32,52,59,87,44,4)
        seam(24,28,37,39,53,40,1.4)
        scute(63,23,12,15)
        scute(48,18,7,10)
      } else {
        for(const [x,y,r] of [[33,39,2],[46,46,1.3],[57,36,2.3],[68,47,1.5],[39,50,1]]) {
          dot(warm,.47,x,y,r)
          stroke(white,.6,x-r,y+r,x,y+2*r,x+r,y,.8)
        }
        stroke(warm,.21,30,62,47,75,70,59,6)
      }
    }
  }
}

export function paintRelief(gaze: OffscreenCanvas) {
  const n = reliefSize
  const { ctx, canvas } = pixels(gaze.width, surfaceTop + surfaceSize)
  ctx.drawImage(gaze,0,0,gaze.width,reliefTop,0,0,gaze.width,reliefTop)
  for (const [i,panel] of panels.entries()) {
    const x = i%reliefColumns*n, y = reliefTop + Math.floor(i/reliefColumns)*n
    ctx.save()
    ctx.translate(x,y)
    ctx.scale(n/100,n/100)
    carve(ctx,panel)
    ctx.restore()
    const block = ctx.getImageData(x,y,n,n)
    for (let j=0;j<n;j++) for (let k=0;k<n;k++) {
      const p = (j*n+k)*4+3
      const r = Math.hypot((k+.5)*2/n-1,(j+.5)*2/n-1)
      // Taper only at the rim where neighbouring planes interlock.
      block.data[p] = 17*Math.round(block.data[p]/17 * Math.max(0,Math.min(1,(1-r)*4)))
    }
    ctx.putImageData(block,x,y)
  }
  paintSurfaces(ctx)
  return canvas
}
