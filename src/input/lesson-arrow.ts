export function bindLessonArrow() {
  document.body.insertAdjacentHTML('beforeend', `
    <svg id="lesson-arrow" aria-hidden="true" stroke="#302734" stroke-width="3" stroke-linejoin="round" fill="#ffcd55">
      <g>
        <path/>
        <path stroke="none" fill="#fff1ae"/>
        <path d="M-5-27 -16-32 -16-26 0-2 16-26 16-32 5-27"/>
        <path stroke="none" fill="#fff1ae" d="M-14-29 -2-23 0-6 -14-27Z"/>
        <path stroke="none" fill="#dd8039" d="M0-6 2-23 14-29 14-27Z"/>
      </g>
    </svg>`)
  const arrow = document.querySelector<SVGSVGElement>('#lesson-arrow')!
  const group = arrow.querySelector('g')!
  const [shaft, shine] = group.children

  let targets: HTMLButtonElement[] = []
  let panel: HTMLDialogElement | null

  function position() {
    if (!targets.length) return
    const list = panel?.querySelector(targets[0].matches('.node') ? '#tree-scroll' : '#army-list')
    const bounds = (list ?? panel)?.getBoundingClientRect()
    const upper = bounds?.top ?? 0
    const lower = bounds?.bottom ?? innerHeight
    const visible = targets.map(button => button.getBoundingClientRect())
      .filter(rect => rect.width && rect.bottom > upper && rect.top < lower
        && rect.right > (bounds?.left ?? 0) && rect.left < (bounds?.right ?? innerWidth))
    arrow.style.display = visible.length ? 'block' : 'none'
    if (!visible.length) return

    const left = Math.max(bounds?.left ?? 0, Math.min(...visible.map(rect => rect.left)))
    const right = Math.min(bounds?.right ?? innerWidth, Math.max(...visible.map(rect => rect.right)))
    const top = Math.max(upper, Math.min(...visible.map(rect => rect.top)))
    const bottom = Math.min(lower, Math.max(...visible.map(rect => rect.bottom)))
    // Approach Home from the side to clear the zoom buttons above it.
    if (targets[0].id === 'home') {
      const middle = (top + bottom) / 2
      group.setAttribute('transform', `translate(${left} ${middle}) rotate(-90)`)
      return draw(middle - innerHeight * .48, innerWidth * .45 - left)
    }
    const tip = (left + right) / 2
    const down = top + bottom >= innerHeight
    const edge = down ? top : bottom
    const dx = innerWidth * (tip < innerWidth / 2 ? .55 : .45) - tip
    group.setAttribute('transform', `translate(${tip} ${edge}) scale(${dx < 0 ? -1 : 1} ${down ? 1 : -1})`)
    draw(Math.abs(dx), innerHeight * .48 - (down ? edge : innerHeight - edge))
  }

  function draw(x: number, offset: number) {
    const y = Math.min(offset, -78)
    const bend = y - Math.min(60, -y * .32, Math.abs(x) * .4)
    shaft.setAttribute('d', `M${x} ${y} C${x / 2} ${bend} -5 ${bend} -5 -26 h10 C5 ${bend + 12} ${x / 2} ${bend + 6} ${x} ${y}Z`)
    shine.setAttribute('d', `M${x} ${y} C${x / 2} ${bend} -3 ${bend} -3 -26 h3 C0 ${bend + 5} ${x / 2} ${bend + 3} ${x} ${y}Z`)
  }

  const resize = new ResizeObserver(position)
  function refresh() {
    resize.disconnect()
    panel = document.querySelector('dialog[open]:not(#journal, #army-picker)') ?? document.querySelector('dialog[open]')
    targets = [...document.querySelectorAll<HTMLButtonElement>('button[data-guide]')]
      .filter(button => button.closest('dialog') === panel && !button.closest('[role=tabpanel][hidden]'))
    if (!targets.length) {
      arrow.remove()
      return
    }
    const host = panel ?? document.body
    if (arrow.parentElement !== host) host.append(arrow)
    for (const target of targets) resize.observe(target)
    if (panel) resize.observe(panel)
    position()
  }

  new MutationObserver(refresh).observe(document.body, { subtree: true, attributeFilter: ['data-guide', 'open', 'aria-selected'] })
  window.addEventListener('resize', position)
  document.addEventListener('scroll', position, true)
  document.addEventListener('upgrade-view', position)
  refresh()
}
