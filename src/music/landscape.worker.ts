import { renderBlock, type Track } from './landscape.ts'

self.onmessage = ({ data }: MessageEvent<Track>) => {
  function render() {
    const block = renderBlock(data, Math.random)
    self.postMessage(block, { transfer: [block.left.buffer, block.right.buffer] })
  }
  self.onmessage = render
  render()
}
