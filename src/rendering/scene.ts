import { projection, stride, type Snapshot, type View } from '../world.ts'
import { atlas, castleY, directions, tile } from './soldier.ts'
import { field } from './field.ts'

const vertex = `#version 300 es
layout(location=0) in vec2 position;
layout(location=1) in vec2 source;
layout(location=2) in vec2 size;
uniform vec2 viewport;
uniform vec2 sheet;
uniform vec2 keepOrigin;
out vec2 uv;
out vec2 wall;
void main(){
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  uv = (source + corner * size) / sheet;
  vec2 pixel = position + corner * size;
  bool behind = source.y < ${castleY}. && position.y + 23. < keepOrigin.y + 123.;
  wall = behind ? pixel - keepOrigin : vec2(-1.);
  vec2 p = pixel / viewport;
  gl_Position = vec4(p.x * 2. - 1., 1. - p.y * 2., 0., 1.);
}`

const fragment = `#version 300 es
precision highp float;
in vec2 uv;
in vec2 wall;
uniform sampler2D sprites;
out vec4 color;
void main(){
  color = texture(sprites, uv);
  if (wall.x >= 0. && wall.y >= 0. && wall.x < 144. && wall.y < 152.) {
    float covered = texelFetch(sprites, ivec2(wall) + ivec2(0, ${castleY}), 0).a;
    vec3 tint = mix(color.rgb, vec3(.24, .93, 1.) * color.a, .42);
    color = mix(color, vec4(tint, color.a) * .52, covered);
  }
}`

function programFor(gl: WebGL2RenderingContext) {
  const program = gl.createProgram()
  for (const [kind, code] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
    const shader = gl.createShader(kind)
    if (!shader) throw new Error('Cannot create a WebGL shader')
    gl.shaderSource(shader, code)
    gl.compileShader(shader)
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? 'Shader compilation failed')
    gl.attachShader(program, shader)
    gl.deleteShader(shader)
  }
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? 'Shader linking failed')
  return program
}

export function createScene(canvas: HTMLCanvasElement, ground: HTMLCanvasElement) {
  const context = canvas.getContext('webgl2', { antialias: false, depth: false })
  const terrain = ground.getContext('2d')
  if (!context || !terrain) throw new Error('Swarmolish requires WebGL 2 and Canvas 2D')
  const gl = context, background = terrain
  const program = programFor(gl)
  gl.useProgram(program)
  const sheet = atlas()
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture())
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sheet)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
  gl.uniform2f(gl.getUniformLocation(program, 'sheet'), sheet.width, sheet.height)
  gl.enable(gl.BLEND)
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  for (let i = 0; i < 3; i++) {
    gl.enableVertexAttribArray(i)
    gl.vertexAttribPointer(i, 2, gl.FLOAT, false, 24, i * 8)
    gl.vertexAttribDivisor(i, 1)
  }

  let rows = new Int32Array(0)
  let links = new Int32Array(0)
  let instances = new Float32Array(0)
  let used = 0
  function sprite(x: number, y: number, u: number, v: number, w: number, h: number) {
    instances[used++] = x
    instances[used++] = y
    instances[used++] = u
    instances[used++] = v
    instances[used++] = w
    instances[used++] = h
  }

  function resize(view: View): void {
    canvas.width = ground.width = view.w
    canvas.height = ground.height = view.h
    background.drawImage(field(view), 0, 0)
    rows = new Int32Array(view.h + 64)
    gl.viewport(0, 0, view.w, view.h)
    gl.uniform2f(gl.getUniformLocation(program, 'viewport'), view.w, view.h)
    gl.uniform2f(gl.getUniformLocation(program, 'keepOrigin'), view.cx - 72, view.cy - 115)
  }

  function draw(view: View, old: Snapshot, now: Snapshot, alpha: number) {
    const { data, count } = now
    if (links.length < count + 1) {
      links = new Int32Array(2 * (count + 1))
      instances = new Float32Array((2 * links.length + 1) * 6)
    }
    const position = (i: number) => i >= old.count * stride ? data[i] : old.data[i] + (data[i] - old.data[i]) * alpha
    // Bucket feet by screen row. Keep the rear ranks visible through the walls.
    rows.fill(-1)
    for (let n = 0; n < count; n++) {
      const row = Math.round(view.cy + position(n * stride + 1) * projection) + 32
      if (row < 0 || row >= rows.length) continue
      links[n] = rows[row]
      rows[row] = n
    }
    used = 0
    sprite(view.cx - 72, view.cy - 115, 0, castleY, 144, 152)
    for (let row = 0; row < rows.length; row++) {
      const y = row - 32
      for (let n = rows[row]; n !== -1; n = links[n]) {
        const i = n * stride
        const x = Math.round(view.cx + position(i))
        if (x < -16 || x > view.w + 16) continue
        const dir = (Math.round(data[i + 2] * directions / (2 * Math.PI)) + directions) % directions
        const swing = data[i + 4]
        const frame = swing < 0 ? Math.floor(data[i + 3] / 3) : swing < 4 ? 4 : swing < 7 ? 5 : swing < 10 ? 6 : swing < 14 ? 7 : 0
        sprite(x - 16, y - 23, dir * tile, frame * tile, tile, tile)
      }
    }
    // Show impacts above the helmets even when the front rank is packed.
    for (let i = 0; i < count * stride; i += stride) {
      const age = data[i + 4] - 7
      if (age < 0 || age > 4) continue
      const x = view.cx + Math.round(data[i] * 0.83)
      const y = view.cy + Math.round(data[i + 1] * projection * 0.83) - 13
      sprite(x - 8, y - 8 - age, 144 + age * 16, castleY, 16, 16)
    }
    gl.clear(gl.COLOR_BUFFER_BIT)
    gl.bufferData(gl.ARRAY_BUFFER, instances.subarray(0, used), gl.STREAM_DRAW)
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, used / 6)
  }
  return { resize, draw, sheet }
}
