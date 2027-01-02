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
      const quiet = replaceOnce(unsaved, 'restorePreferences()', `Object.assign(preferences, { volume: 0, ambience: 0, music: 0, numbers: false })`)
      return replaceOnce(quiet, 'freshCampaign(seed, false)', 'readmeCampaign()') + `
        import { unit } from './content/units.ts'
        import { identity } from './generation/campaign-base.ts'
        import { saveBindings, shortcuts } from './input/hotbar-layout.ts'

        function readmeCampaign() {
          const fresh = freshCampaign(seed, false)
          if (location.search !== '?kingdom') return fresh
          const sites = [
            { col: 0, row: 0, level: 64 },
            { col: -1, row: 0, level: 32 },
            { col: 118, row: 106, level: 128 },
            { col: 118, row: 110, level: 64 },
            { col: 118, row: 114, level: 16 },
            { col: -3, row: 0, level: 8 },
          ]
          const rewards: Rewards = [...fresh.rewards, { kind: 'spell', id: 'fireball' }, { kind: 'ability', id: 'raiseSettlement' }]
          const towns: Town[] = sites.map(({ col, row, level }) => ({ id: identity(col, row), level, race: 'demons' }))
          return {
            ...fresh, ...saveOnboardings(skippedOnboardings), rewards, towns,
            owned: sites, openingMilestone: openingMilestones.expeditionAvailable,
          }
        }

        const pointer = new Image(76, 76)
        pointer.src = '/src/input/wand.svg'
        function selectBrush(key: string) {
          const slot = shortcuts.indexOf(key)
          if (slot < 0) throw new Error('Unknown capture shortcut ' + key)
          hotbar.activateSlot(slot)
        }
        function stroke(key: string, points: [number, number][]) {
          selectBrush(key)
          points.forEach(([x, y], i) => brushCommand({ type: i ? 'move' : 'down', x, y }))
          brushCommand({ type: 'end' })
        }
        async function prepareCapture() {
          if (innerWidth !== 1920 || innerHeight !== 1080) throw new Error('Set the viewport to 1920 × 1080')
          await worldMap()
          await pointer.decode()
          if (!drawn || campaign.hidden || changing || owned.size) throw new Error('Start from the opening clearing')
          setOnboardings(skippedOnboardings)
          send({ type: 'settle', site: kingdom.capital.id })
          capture(kingdom.capital)
        }
        window.readme = {
          async kingdom() {
            if (!towns.length || !drawn || campaign.hidden) throw new Error('Wait for the game at /?kingdom')
            await worldMap()
            map.camera.jump({ x: -1240, y: 10, zoom: .216 })
            map.wizard.teleport({ x: -1000, y: 1100 })
          },
          async prepareAttack() {
            await prepareCapture()
            const recruits = [unit.worker, unit.archer, unit.fast, unit.infantry, unit.flier, unit.medic, unit.legendary]
            const spells = ['fireball', 'healing', 'shockWave', 'tornado'] as const
            const choices: Rewards = [
              ...recruits.map(troop => ({ kind: 'unit' as const, troop })),
              ...spells.map(id => ({ kind: 'spell' as const, id })),
            ]
            hotbar.bindings = saveBindings(armyFor(choices), [
              'eraser', unit.worker, unit.archer, unit.fast, unit.legendary,
              'recallAll', 'fireball', 'healing', undefined, 'shockWave',
              unit.flier, unit.infantry, unit.medic, 'tornado',
            ])
            applyUpgrades(choices, 0, openingMilestones.expeditionAvailable)
          },
          async prepare() {
            await prepareCapture()
            applyUpgrades([unit.worker, unit.archer, unit.fast].map(troop => ({ kind: 'unit', troop })), 0, openingMilestones.expeditionAvailable)
          },
          async town() {
            if (changing || !army.roster.includes(unit.legendary)) throw new Error('Run readme.prepareAttack() and wait for the Lord of the Inferno')
            const town = (await loadKingdom()).plan.sites.find(p => p.id === 123572)
            if (town?.name !== 'South Stonefall') throw new Error('Check the town on seed 417')
            map.camera.jump({ x: town.x + 47, y: town.y * projection + 66, zoom: 2.25 })
            map.wizard.relocate({ x: town.x - 190, y: town.y + 420 })
          },
          draw() {
            if (site.id !== 123572 || changing || workerPaused || pointer.isConnected) throw new Error('Start a fresh take at South Stonefall')
            const orders: [number, string, ...[number, number][]][] = [
              [0, '5', [362, 116]],
              [1320, 'Z', [275, 385]],
              [1370, 'Z', [352, 331]],
              [1570, '4', [-90, 405]],
              [1620, '4', [6, 412]],
              [1720, '4', [85, 379]],
              [1770, 'X', [127, 384]],
              [1970, '3', [-87, 443], [-20, 465], [49, 440], [98, 404]],
            ]
            for (const [ms, key, ...points] of orders) setTimeout(() => stroke(key, points), ms)
            setTimeout(() => {
              const line: [number, number][] = [[-110, 486], [-65, 521], [-4, 552], [74, 534], [139, 481], [194, 454], [269, 454], [340, 490]]
              stroke('2', line)
              // Browser recordings omit the hardware cursor. Double the SVG and its 9px hotspot together.
              const [x, y] = line.at(-1)!
              const view = map.spellView
              const left = innerWidth / 2 + (site.x + x - view.x) * view.zoom - 18
              const top = innerHeight / 2 + ((site.y + y) * projection - view.y) * view.zoom - 18
              Object.assign(pointer.style, { position: 'fixed', pointerEvents: 'none', zIndex: 10, left: left + 'px', top: top + 'px' })
              document.body.append(pointer)
            }, 2460)
          },
          async city() {
            pointer.remove()
            selectBrush('2')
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
