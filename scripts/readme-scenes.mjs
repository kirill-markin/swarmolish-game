import { createServer } from 'vite'

// Only the local capture server exposes these controls. Reload for a fresh, unsaved take.
function replaceOnce(source, anchor, replacement) {
  if (source.split(anchor).length !== 2) throw new Error('Update the README scene hook for ' + anchor)
  return source.replace(anchor, replacement)
}

const server = await createServer({
  server: { host: '127.0.0.1', port: 5197, strictPort: true },
  define: { 'import.meta.env.VITE_DEBUG': JSON.stringify('false') },
  plugins: [{
    name: 'readme-scenes',
    enforce: 'pre',
    transform(source, id) {
      if (id.endsWith('/src/campaign.ts')) {
        return replaceOnce(source, 'jump: (site: Location)', 'camera, overview, jump: (site: Location)')
      }
      if (!id.endsWith('/src/main.ts')) return
      const seeded = replaceOnce(source, '\nconst seed = newSeed()', '\nconst seed = 417')
      const unsaved = replaceOnce(seeded, 'await openCampaign(seed).catch', 'await Promise.resolve(undefined).catch')
      return replaceOnce(unsaved, 'restorePreferences()', `Object.assign(preferences, { mute: true, numbers: false })`) + `
        import { preferences } from './preferences.ts'
        import { unit } from './content/units.ts'

        const pointer = new Image(76, 76)
        pointer.src = '/src/input/wand.svg'
        function stroke(key: string, points: [number, number][]) {
          hotbar.activate(key)
          points.forEach(([x, y], i) => brushCommand({ type: i ? 'move' : 'down', x, y }))
          brushCommand({ type: 'end' })
        }
        window.readme = {
          async prepare() {
            if (innerWidth !== 1920 || innerHeight !== 1080) throw new Error('Set the viewport to 1920 × 1080')
            await worldMap()
            await pointer.decode()
            if (!drawn || campaign.hidden || changing || owned.size) throw new Error('Start from the opening clearing')
            setOnboardings(skippedOnboardings)
            send({ type: 'settle', site: kingdom.capital.id })
            capture(kingdom.capital)
            applyUpgrades([unit.archer, unit.fast].map(troop => ({ kind: 'unit', troop })), 0, openingMilestones.expeditionAvailable)
          },
          async town() {
            if (changing || !owned.size) throw new Error('Wait for the upgraded army')
            const town = (await loadKingdom()).plan.sites.find(p => p.id === 123572)
            if (town?.name !== 'South Stonefall') throw new Error('Check the town on seed 417')
            map.camera.jump({ x: town.x - 20, y: town.y * projection + 125, zoom: 3.35 })
            map.wizard.relocate({ x: town.x - 190, y: town.y + 420 })
          },
          draw() {
            if (site.id !== 123572 || changing || !playing || pointer.isConnected) throw new Error('Start a fresh take at South Stonefall')
            stroke('4', [[-80, 370], [-15, 305], [60, 345]])
            setTimeout(() => stroke('3', [[-105, 425], [-56, 392], [35, 382], [110, 345]]), 230)
            setTimeout(() => {
              const line: [number, number][] = [[-142, 452], [-100, 473], [-55, 483], [0, 486], [45, 470], [85, 429], [115, 412], [148, 406]]
              stroke('2', line)
              // Browser recordings omit the hardware cursor. Double the SVG and its 9px hotspot together.
              const [x, y] = line.at(-1)!
              const view = map.spellView
              const left = innerWidth / 2 + (site.x + x - view.x) * view.zoom - 18
              const top = innerHeight / 2 + ((site.y + y) * projection - view.y) * view.zoom - 18
              Object.assign(pointer.style, { position: 'fixed', pointerEvents: 'none', zIndex: 10, left: left + 'px', top: top + 'px' })
              document.body.append(pointer)
            }, 570)
          },
          async city() {
            pointer.remove()
            hotbar.activate('2')
            const city = (await loadKingdom()).plan.sites.find(p => p.id === 6)
            if (city?.name !== 'Greenhold') throw new Error('Check the metropolis on seed 417')
            map.camera.jump({ x: city.x - 35, y: city.y * projection - 50, zoom: .61 })
          },
          world() {
            pointer.remove()
            map.camera.jump(map.overview())
          },
        }
      `
    },
  }],
})
await server.listen()
server.printUrls()
