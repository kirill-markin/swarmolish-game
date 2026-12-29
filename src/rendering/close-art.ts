// Surface marks stay in the sprite's own pixel grid during a pan. Clamp the
// neighborhood to the current frame so a neighboring pose can never bleed in.
export const closeArt = `
uniform float detail;
uniform sampler2D detail0, detail1, detail2, detail3;
in vec2 local;
flat in vec2 extent;
flat in vec2 origin;
flat in vec2 pitch;
flat in float material;
flat in vec2 selection;
flat in vec4 region;
vec4 sampleArt(sampler2D page) {
  vec4 base = texture(page, uv);
  if (detail == 0. || material == 0. || base.a < .99) return base;
  vec2 cell = floor(local);
  vec2 point = fract(local);
  vec2 dir = step(vec2(.5), point) * 2. - 1.;
  vec2 edge = extent - 1.;
  vec4 a = texture(page, (origin + clamp(cell + vec2(dir.x,0), vec2(0), edge) + .5) * pitch);
  vec4 b = texture(page, (origin + clamp(cell + vec2(0,dir.y), vec2(0), edge) + .5) * pitch);
  if (a.a > .99 && b.a > .99 && distance(a.rgb,b.rgb) < .09 &&
      dot(abs(point - .5), vec2(1)) > .49) base.rgb = (a.rgb + b.rgb) * .5;
  vec3 c = base.rgb;
  float shade = 0.;
  if (material == 2.) {
    // Offset courses of shingles, stone joints and vertical timber grain.
    bool roof = c.b > c.r * 1.22 || c.r > c.g * 1.7;
    vec2 p = local;
    p.y += abs(local.x - .5 * extent.x) * .48;
    bool timber = !roof && c.r > c.b * 1.65;
    vec2 span = timber ? vec2(2.5, 9.) : roof ? vec2(3., 1.75) : vec2(4., 2.25);
    p.x += mod(floor(p.y / span.y), 2.) * span.x * .5;
    vec2 seam = mod(p, span);
    if (min(seam.x, seam.y) < .26) shade = -.08;
    else if (seam.y < .52 || (timber && seam.x < .52)) shade = .055;
    if (c.r > c.g * 1.8 || c.r > .9 || c.b > .9) shade *= .28;
  } else if (material == 3.) {
    vec2 leaf = mod(local + vec2(floor(local.y / 2.),0), vec2(2.5,2.));
    if (leaf.x + leaf.y < 1.) shade = .075;
    if (leaf.x + leaf.y > 3.2) shade = -.055;
  } else {
    shade = .24 * dot(c - .5 * (a.rgb + b.rgb),vec3(.3,.5,.2)) * (dir.x + dir.y);
  }
  base.rgb += shade * smoothstep(.16, .46, max(c.r, max(c.g,c.b)));
  return mix(texture(page, uv), base, detail);
}
vec4 closeColor() {
  vec4 base = vec4(0.);
  if (selection.y < 1.) base = unitPage == 0. ? sampleArt(humanUnits) : sampleArt(demonUnits);
  if (selection.y <= 0.) return base;
  vec2 p = (region.xy + local) / region.zw;
  vec4 fine = selection.x == 0. ? texture(detail0,p) : selection.x == 1. ? texture(detail1,p)
    : selection.x == 2. ? texture(detail2,p) : texture(detail3,p);
  return mix(base, fine, selection.y);
}
`
