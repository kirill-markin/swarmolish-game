export const rockPixel = 3
export const granite = [0x423544, 0x5b4954, 0x755b59, 0x967064, 0xb18a70, 0xd1a87e, 0xe9ca96]
export const basalt = [0x302438, 0x493047, 0x663c4e, 0x854d50, 0xa66455, 0xc4815a, 0xe2a266]

export const rockBlock = (n: number) => Math.floor(n / rockPixel) * rockPixel
