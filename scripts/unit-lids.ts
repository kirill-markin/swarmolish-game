import { eyeWidth, eyeHeight, irises } from '../src/rendering/macro-unit-layout.ts'

// Closed lids share their lash and lower contour with the moving eyes.
// Add the shadow of the socket, crease, broken highlights and fur on the
// existing opaque lid only, leaving the cheek and the lash untouched.
export function finishLids(canvas: OffscreenCanvas) {
  const ctx = canvas.getContext('2d')!
  for (const [row,iris] of irises.entries()) {
    if (['bell','lens','furnace','visor'].includes(iris)) continue
    const left = eyeWidth*4, top = eyeHeight*row
    const image = ctx.getImageData(left,top,eyeWidth,eyeHeight)
    const slit = iris === 'ember' || iris === 'jade' || iris === 'coals'
    for (let j=0;j<eyeHeight;j++) for (let i=0;i<eyeWidth;i++) {
      const p = (j*eyeWidth+i)*4
      if (!image.data[p+3] || image.data[p]<70) continue
      const x = (2*i+1-eyeWidth)/eyeWidth, y = (2*j+1-eyeHeight)/eyeWidth
      const v = y-(slit ? .43*x : -.06*x)
      const curve = v+.49*x*x, rim = curve+.22
      const hair = Math.sin(76*x+19*v+8*x*x)
      let shade = curve < -.28 || Math.abs(x)>.61 ? -26 : curve < -.16 ? -10 : 0
      if (Math.abs(rim)<.025 && x>-.54 && x<.35) shade = -43
      if (curve>-.16 && curve<.014 && x>-.47 && x<.24) shade = 19
      if (curve>-.11 && curve<-.045 && x>-.34 && x<-.11) shade = 46
      if (curve>.05 && curve<.105 && Math.abs(x)<.57) shade = -14
      if (iris==='horse' && hair>.42 && curve<.1 && Math.abs(x)>.16) shade += 13
      if (slit && Math.abs(curve-.085-.05*Math.cos(21*x))<.013) shade = -29
      // A narrow catchlight follows the roll of the shut lid. Keep its
      // crest wide enough for the centre texel of the baked eye.
      const roll = (curve + .016*(1-Math.cos(22*x))) * (iris === 'horse' ? .4 : 1)
      if ((x/.41)**2 + (roll/.075)**2 < 1) {
        shade = roll<-.041 ? 4 : roll<-.027 ? 48 : roll<.029 ? 19 : roll<.046 ? -35 : -11
      }
      image.data[p] += shade
      image.data[p+1] += shade*.78
      image.data[p+2] += shade*.52
    }
    ctx.putImageData(image,left,top)
  }
  return canvas
}
