// WebGL 2 requires constant sampler indices. Larger crowds use consecutive batches.
export const closeBatch = 8
// Page zero is scenery, followed by the two faction sheets and the wizard.
export const wizardPage = 3
export const structurePage = wizardPage + 1

// Resolve the circular bands and sixteen ticks on the current drawing grid.
// Sample their baked colors halfway between ticks, before the 2:1 projection.
export const closeArt = `
uniform float detail;
uniform sampler2D pages[${closeBatch}];
in vec2 local;
flat in float foliage;
flat in float radial;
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
vec2 ringSample(vec2 point) {
  vec2 q = abs(point - 24.);
  float r = length(q);
  if (r > 22.5) return vec2(0.);
  float d = r < 19.5 ? 0. : r < 20. ? 19.75 : r < 21.5 ? 20.75 : 22.;
  if (r >= 16. && r <= 21.) {
    vec2 p = vec2(max(q.x,q.y), min(q.x,q.y));
    if (p.y <= .5 || (r >= 19. && (p.x - p.y <= .707107 ||
        abs(dot(p,vec2(-.382683,.923880))) <= .5))) d = 19.75;
  }
  return vec2(24.) + d * vec2(.980785,.195090);
}
vec4 closeColor() {
  vec4 base = vec4(0.);
  if (selection.y < 1.) base = unitPage < 0. ? sceneryColor()
    : unitPage == 0. ? texture(humanUnits, uv) : unitPage == 1. ? texture(demonUnits, uv) : texture(wizardUnits, uv);
  if (selection.y <= 0.) return base;
  vec2 point = radial > 0. ? ringSample(local) : local;
  if (any(lessThan(point, crop.xy)) || any(greaterThanEqual(point, crop.zw))) return base * (1. - selection.y);
  vec2 p = (region.xy + point) / region.zw;
  ${Array.from({ length: closeBatch }, (_, i) =>
    `if (selection.x == ${i}.) return mix(base, texture(pages[${i}],p), selection.y);`).join('\n  ')}
  return base;
}
`
