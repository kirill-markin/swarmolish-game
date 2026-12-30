// WebGL 2 requires constant sampler indices. Larger crowds use consecutive batches.
export const closeBatch = 8

// Snap surface marks to the sprite grid so courses and leaves stay put while panning.
export const closeArt = `
uniform float detail;
uniform sampler2D pages[${closeBatch}];
in vec2 local;
flat in vec2 extent;
flat in float material;
flat in vec2 selection;
flat in vec4 region;
flat in vec4 crop;
vec4 sampleArt(sampler2D page) {
  vec4 base = texture(page, uv);
  if (detail == 0. || material < 2. || base.a < .99) return base;
  vec2 cell = floor(local * 2.) * .5;
  vec3 c = base.rgb;
  float shade = 0.;
  if (material == 2.) {
    // Offset courses of shingles, stone joints and vertical timber grain.
    bool roof = c.b > c.r * 1.22 || c.r > c.g * 1.7;
    vec2 p = cell;
    p.y += abs(cell.x - .5 * extent.x) * .48;
    bool timber = !roof && c.r > c.b * 1.65;
    vec2 span = timber ? vec2(2.5, 9.) : roof ? vec2(3., 1.75) : vec2(4., 2.25);
    p.x += mod(floor(p.y / span.y), 2.) * span.x * .5;
    vec2 seam = mod(p, span);
    if (min(seam.x, seam.y) < .26) shade = -.046;
    else if (seam.y < .52 || (timber && seam.x < .52)) shade = .032;
    if (c.r > c.g * 1.8 || c.r > .9 || c.b > .9) shade *= .28;
  } else if (material == 3.) {
    vec2 leaf = mod(cell + vec2(floor(cell.y / 2.),0), vec2(3.5, 2.5));
    if (leaf.x + leaf.y < 1.) shade = .048;
    if (leaf.x + leaf.y > 4.5) shade = -.032;
  }
  base.rgb += detail * shade * smoothstep(.16, .46, max(c.r, max(c.g,c.b)));
  return base;
}
vec4 closeColor() {
  vec4 base = vec4(0.);
  if (selection.y < 1.) base = unitPage == 0. ? sampleArt(humanUnits) : sampleArt(demonUnits);
  if (selection.y <= 0.) return base;
  if (any(lessThan(local, crop.xy)) || any(greaterThanEqual(local, crop.zw))) return base * (1. - selection.y);
  vec2 p = (region.xy + local) / region.zw;
  ${Array.from({ length: closeBatch }, (_, i) =>
    `if (selection.x == ${i}.) return mix(base, texture(pages[${i}],p), selection.y);`).join('\n  ')}
  return base;
}
`
