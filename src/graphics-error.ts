import { graphicsUnavailable } from './locale/en/game.ts'

export class GraphicsError extends Error {
  readonly code: 'webgl2' | 'canvas2d'

  constructor(code: GraphicsError['code']) {
    super(graphicsUnavailable[code])
    this.code = code
  }
}
