import { unit, unitFor, type UnitDefinition } from '../src/content/units.ts'
import journal from '../src/input/journal.svg?raw'
import wand from '../src/input/wand.svg?raw'
import * as text from '../src/locale/en/landing.ts'
import page from '../src/locale/en/page.json'
import { unitName } from '../src/locale/en/units.ts'
import { website } from '../src/platforms.ts'
import { creatureFigure } from './bestiary.ts'
import { escapeHtml, siteName } from './html.ts'

const logo = '<a class="wordmark" href="/"><img src="/favicon.svg" alt="" width="42" height="42">Swarm<span>olish</span></a>'
const play = `<a class="site-play" href="/play"><span data-play>${text.playNow}</span></a>`

export function header(path: string): string {
  const active = path.startsWith('/bestiary/') ? ' aria-current="location"' : ''
  return `<header class="site-header"><nav class="site-width" aria-label="${text.navigation}">
    ${logo}
    <a class="site-guide" href="${path === '/' ? '' : '/'}#how-to-play"><span aria-hidden="true">${wand}</span>${text.howToPlay}</a>
    <a href="/bestiary/"${active}><span aria-hidden="true">${journal}</span>${text.bestiary}</a>
    ${path === '/' ? '' : play}
  </nav></header>`
}

export function footer(): string {
  return `<footer class="site-footer"><div class="site-width">
    ${logo}
    <a href="/privacy">${text.privacy}</a>
    <button type="button" data-sharing hidden></button>
  </div></footer>`
}

const screenshots = {
  swarm: 'c7db3dde20c42cee77f031e67bdde1fc20e3e78c1aa207a58f289ff4c64b1a4c',
  city: 'eb0dd2c22341400e8266ddb7d23981cc1180f69b05601c8b9adaaacf44c75610',
  kingdom: 'e9fb90b27d4f86fa9e4fd2d60cd7373c1e2afae20a184e7b0cc003ed5f12a59c',
}

function step(key: keyof typeof screenshots): string {
  const { title, text: copy, alt } = text.steps[key]
  return `<li>
    <img src="https://assets.swarmolish.com/v1-${screenshots[key]}.webp" width="960" height="540" loading="lazy" alt="${alt}">
    <h3>${title}</h3>
    <p>${copy}</p>
  </li>`
}

function creature(troop: UnitDefinition): string {
  const { path, figure } = creatureFigure(troop)
  return `<a href="${path}"><span aria-hidden="true">${figure}</span>${escapeHtml(unitName(troop))}</a>`
}

export function landing() {
  const army = [unitFor('demons', unit.worker), unitFor('humans', unit.fast), unitFor('demons', unit.legendary)]
  const body = `<main class="landing">
    <section class="siege" aria-labelledby="headline">
      <video id="gameplay" muted loop playsinline preload="none" poster="${poster}" src="https://assets.swarmolish.com/v1-1584f25d50119c2e4de3471f4b52b2244b7ac4ad415f9f1942ed0fda8c080dcb.mp4" aria-label="${text.gameplay}"></video>
      <div class="site-width">
        <h1 id="headline">${text.headline}<br><span>${text.punchline}</span></h1>
        <p>${text.introduction}</p>
        ${play}
        <small>${text.free}</small>
      </div>
      <button id="toggle-gameplay" type="button" aria-label="${text.playVideo}" aria-controls="gameplay" hidden></button>
    </section>
    <section class="site-width instructions" id="how-to-play">
      <h2>${text.howToPlay}</h2>
      <ol>${step('swarm')}${step('city')}${step('kingdom')}</ol>
    </section>
    <section class="army-preview"><div class="site-width">
      <div>
        <h2>${text.meet}</h2>
        <p>${text.guide}</p>
        <a class="browse" href="/bestiary/"><span aria-hidden="true">${journal}</span>${text.browse}</a>
      </div>
      <div class="troops">${army.map(creature).join('')}</div>
    </div></section>
  </main>`
  const schema = {
    '@type': 'WebSite', name: siteName, url: website + '/',
    mainEntity: {
      '@type': 'VideoGame', name: siteName, url: website + '/play',
      description: text.description, image: page.shareImage,
      genre: 'Real-time strategy', gamePlatform: 'Web browser', isAccessibleForFree: true,
      offers: { '@type': 'Offer', price: 0, priceCurrency: 'USD' },
    },
  }
  return { path: '/', title: text.title, description: text.description, body, schema }
}

const poster = 'https://assets.swarmolish.com/v1-66a2dadf6531acc441686093b82a4bbe88dbf4a1ff6c7a8761b9dcd5bdb84cf9.webp'
