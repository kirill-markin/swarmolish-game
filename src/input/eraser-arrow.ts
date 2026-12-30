export function bindEraserArrow(bar: HTMLElement) {
  bar.insertAdjacentHTML('afterend', `
    <svg id="eraser-arrow" aria-hidden="true" stroke="#302734" stroke-width="3" stroke-linejoin="round" fill="#ffcd55">
      <g>
        <path/>
        <path stroke="none" fill="#fff1ae"/>
        <path d="M-5-27 -16-32 -16-26 0-2 16-26 16-32 5-27"/>
        <path stroke="none" fill="#fff1ae" d="M-14-29 -2-23 0-6 -14-27Z"/>
        <path stroke="none" fill="#dd8039" d="M0-6 2-23 14-29 14-27Z"/>
      </g>
    </svg>`)
  const arrow = document.querySelector<SVGSVGElement>('#eraser-arrow')!
  const group = arrow.querySelector('g')!
  const [shaft, shine] = group.children

  function position() {
    if (!arrow.clientWidth) return
    const slot = bar.querySelector<HTMLElement>('[data-tool="eraser"]')!
    const { left, top, width } = slot.getBoundingClientRect()
    const tip = left + width / 2
    const dx = innerWidth * .55 - tip
    const x = Math.abs(dx)
    const y = Math.min(innerHeight * .48 - top, -78)
    const bend = y - Math.min(60, -y * .32, x * .4)
    group.setAttribute('transform', `translate(${tip} ${top}) scale(${dx < 0 ? -1 : 1} 1)`)
    shaft.setAttribute('d', `M${x} ${y} C${x / 2} ${bend} -5 ${bend} -5 -26 h10 C5 ${bend + 12} ${x / 2} ${bend + 6} ${x} ${y}Z`)
    shine.setAttribute('d', `M${x} ${y} C${x / 2} ${bend} -3 ${bend} -3 -26 h3 C0 ${bend + 5} ${x / 2} ${bend + 3} ${x} ${y}Z`)
  }

  const resize = new ResizeObserver(position)
  resize.observe(arrow)
  resize.observe(bar)
  new MutationObserver(position).observe(bar, { subtree: true, attributeFilter: ['data-tool'] })
}
