// WebGL 2 requires constant sampler indices. Larger crowds use consecutive batches.
export const closeBatch = 8
// Page zero is scenery, followed by the two faction sheets and the wizard.
export const wizardPage = 3
export const structurePage = wizardPage + 1

export const closeArt = `
uniform float detail;
uniform sampler2D pages[${closeBatch}];
in vec2 local;
flat in float foliage;
flat in vec2 selection;
flat in vec4 region;
flat in vec4 crop;
vec4 sceneryColor() {
  vec4 base = texture(sprites, uv);
  if (detail == 0. || foliage == 0. || base.a < .99) return base;
  vec2 cell = floor(local * 2.) * .5;
  vec2 leaf = mod(cell + vec2(floor(cell.y / 2.),0), vec2(3.5, 2.5));
  float shade = 0.;
  if (leaf.x + leaf.y < 1.) shade = .048;
  if (leaf.x + leaf.y > 4.5) shade = -.032;
  base.rgb += detail * shade * smoothstep(.16, .46, max(base.r, max(base.g,base.b)));
  return base;
}
vec4 closeColor() {
  vec4 base = vec4(0.);
  if (selection.y < 1.) base = unitPage < 0. ? sceneryColor()
    : unitPage == 0. ? texture(humanUnits, uv) : unitPage == 1. ? texture(demonUnits, uv) : texture(wizardUnits, uv);
  if (selection.y <= 0.) return base;
  if (any(lessThan(local, crop.xy)) || any(greaterThanEqual(local, crop.zw))) return base * (1. - selection.y);
  vec2 p = (region.xy + local) / region.zw;
  ${Array.from({ length: closeBatch }, (_, i) =>
    `if (selection.x == ${i}.) return mix(base, texture(pages[${i}],p), selection.y);`).join('\n  ')}
  return base;
}
`
