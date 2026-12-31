function portal(shadow: string, rim: string, light: string, sparks: string) {
  return `<svg class="recall-icon" viewBox="0 0 24 24" aria-hidden="true">
    <path fill="${shadow}" d="M6 13h12v1h3v2h2v4h-3v2h-4v1H8v-1H4v-2H1v-4h2v-2h3z"/>
    <path fill="#251d3d" d="M7 14h10v1h3v3h-4v1H8v-1H4v-3h3z"/>
    <path fill="${rim}" d="M6 13h3v1H6v1H4v3h3v1h10v-1h3v-3h-2v-1h-3v-1h3v1h3v1h2v4h-3v1h-4v1H8v-1H4v-1H1v-4h2v-1h3z"/>
    <path fill="${light}" d="M3 15h2v1H4v2h3v1h3v1H6v-1H3v-1H1v-2h2zM12 19h4v1h-4zM20 15h2v2h-2z"/>
    ${sparks}
  </svg>`
}

function star(y: number, color: string) {
  return `<g transform="translate(12 ${y})">
    <path fill="${color}" d="M-1 -5h2v3h1v1h3v2h-3v1h-1v3h-2v-3h-1v-1h-3v-2h3v-1h1z"/>
    <path fill="#ffffdc" d="M-1 -2h2v1h1v2h-1v1h-2v-1h-1v-2h1z"/>
  </g>`
}

export const recallSkills = {
  eraser: {
    name: 'Recall',
    effect: 'Drag over your troops to recall them.',
    icon: portal('#4767bf', '#45dfec', '#c2fff2', `
      <path fill="#3f80b8" d="M9 10h6v5h-2v2h-2v-2H9z"/>
      <path fill="#78ffec" d="M11 9h2v6h-2zM5 10h2v2H5zM19 3h2v2h-2zM18 8h2v3h-2z"/>
      ${star(6, '#7cfff4')}`),
  },
  recallAll: {
    name: 'Recall All',
    effect: 'Instantly recall all your troops, even off screen. Keep your selected brush.',
    icon: portal('#9e4638', '#ffac32', '#fff1a8', `
      <path fill="#df662b" d="M4 10h4v4h2v2H7v-2H5v-2H4zM20 10h-4v4h-2v2h3v-2h2v-2h1zM10 7h4v8h-1v2h-2v-2h-1z"/>
      <path fill="#ffcc49" d="M11 7h2v7h-2zM5 10h2v3H5zM17 10h2v3h-2z"/>
      ${star(5, '#ffd453')}
      <path fill="#ffd453" d="M4 6h2v2h2v2H6v2H4v-2H2V8h2zM18 6h2v2h2v2h-2v2h-2v-2h-2V8h2z"/>
      <path fill="#fffad9" d="M4 8h2v2H4zM18 8h2v2h-2z"/>`),
  },
}
