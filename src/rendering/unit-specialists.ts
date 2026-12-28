import type { Race } from '../content/races.ts'
import { ink, light } from './masonry.ts'
import { idleGestures } from './idle.ts'
import { ash, brass, ember, leather, steel, teal, type Joint, type Model } from './unit-projection.ts'

export function runner(m: Model, race: Race, frame: number) {
  const jackal = race === 'demons', pelt = jackal ? ash : leather
  const height = jackal ? 12 : 17, length = jackal ? 13 : 16
  const step = frame === 1 ? 6 : frame === 3 ? -6 : 0
  const leap = frame === 6 ? 4 : frame === 2 ? 2 : 0
  const [look, toss] = idleGestures(frame)
  const turn = look * -m.near * 2, nod = look * 2
  function legs(side: number) {
    for (const f of [-1, 1]) {
      const x = f * (length-4), s = side * 4, reach = f * side * step + leap
      m.beam([x,s,height-2], [x+reach*.7,s,6+leap], 4, pelt)
      m.beam([x+reach*.7,s,6+leap], [x+reach,s,2+Math.abs(step)*.2], 3, jackal ? ash : steel)
      if (jackal) m.beam([x+reach,s,2], [x+reach+3,s+1,1], 2, brass)
    }
  }
  legs(-m.near)
  m.beam([-length+2,0,height], [-length-9,toss*m.near*5,height-6+step*.4+toss*4], 3, pelt)
  m.beam([-length+3,0,height], [length-4,0,height+2], jackal ? 11 : 13, pelt)
  legs(m.near)
  m.beam([length-5,0,height+1], [length+leap,turn,height+nod+(jackal ? 2 : 8)], jackal ? 7 : 6, pelt)
  m.beam([length,turn,height+nod+(jackal ? 3 : 7)], [length+5+leap,turn,height+nod+(jackal ? 1 : 4)], jackal ? 5 : 6, pelt)
  m.volume([length+1,turn+m.near*2,height+nod+(jackal ? 4 : 8)], 1, 1, jackal ? ember : steel)
  for (const side of [-1, 1]) m.beam([length-1,turn+side*2,height+nod+5], [length-4,turn+side*3,height+nod+10+(jackal ? toss * 3 : 0)], 2, pelt)
  if (jackal) {
    for (let i = 0; i < 4; i++) m.beam([5-i*5,0,height+4], [2-i*5,0,height+8], 3, i % 2 ? ember : ash)
    return
  }
  m.beam([-6,0,height+4], [5,0,height+4], 8, teal)
  m.beam([1,0,height+3], [3+leap,0,height+12], 7, teal)
  m.beam([2,m.near*3,height+7], [2,m.near*6,height-6], 4, steel)
  m.volume([4+leap,0,height+16], 4, 4, steel)
  m.beam([5,m.near*6,height+8], [5,m.near*7,height+4+toss*2], 3, brass)
  const tip: Joint = [26+leap-toss*5,m.near*7,height+(frame === 5 || frame === 4 ? 5 : 0)+toss*5]
  const butt: Joint = [-9+toss*4,m.near*7,height+9-toss*3]
  m.beam(butt, tip, 2, leather)
  m.beam(tip, [tip[0]+5,tip[1],tip[2]-1+toss*2], 3, steel)
  m.plate([[tip[0]-7,tip[1],tip[2]], [tip[0]-15,tip[1],tip[2]-2], [tip[0]-12,tip[1],tip[2]-6]], ink, teal[1])
}

export function wings(m: Model, race: Race, frame: number) {
  const demon = race === 'demons'
  const flex = [0,5,1,-5,2,7,-4,-1,1,2,-1,-2][frame]
  const dive = frame === 6 ? -6 : 0
  function wing(side: number) {
    const spine: Joint = [5,0,24+dive]
    const elbow: Joint = [demon ? 1 : -2,side*(demon ? 15 : 13),26+flex]
    const tip: Joint = [demon ? -5 : -8,side*(demon ? 28 : 23),22+flex*2]
    const rear: Joint = [-21,side*2,18]
    m.plate([spine, elbow, tip, ...(demon ? [[-12,side*20,24+flex],[-11,side*13,20+flex]] as Joint[] : []),rear], ink,
      demon ? (side === m.near ? '#9a314c' : '#62314d') : (side === m.near ? '#4fa7a7' : '#cbb784'))
    m.plate([spine,elbow,[-12,side*8,22+flex],rear], ink, demon ? ash[1] : '#e5d38c')
    m.beam(spine,elbow,2,demon ? ash : leather)
    m.beam(elbow,tip,2,demon ? ember : brass)
    if (demon) m.beam(tip,[tip[0]+4,tip[1],tip[2]-6],2,brass)
    else m.beam(rear,[-28,side*3,16+flex],2,teal)
  }
  wing(-m.near)
  if (demon) {
    m.beam([-8,0,12],[9,0,18+dive],8,ash)
    m.volume([11,0,19+dive],4,3,ember)
    for (const side of [-m.near,m.near]) {
      m.beam([2,side*3,13],[6,side*4,4],3,ash)
      m.beam([6,side*4,4],[12,side*4,3],2,brass)
    }
    m.beam([-5,0,10],[-15,0,8],3,ember)
  } else {
    const reach = 10 + Number(frame === 5 || frame === 6) * 4
    m.beam([0,-3,20],[0,-3,6],1,brass)
    m.beam([0,3,20],[0,3,6],1,brass)
    m.beam([-6,0,5],[6,0,5],7,leather)
    m.beam([0,0,7],[2,0,12],5,teal)
    m.volume([3,0,15],3,3,steel)
    m.beam([2,2,10],[reach,2,10],2,steel)
    m.beam([reach,2,10],[reach-4,2,16],2,brass)
    m.beam([reach,2,10],[reach-3,2,5],2,brass)
  }
  wing(m.near)
}

export function legendary(m: Model, race: Race, frame: number) {
  const demon = race === 'demons', strike = frame === 5 ? -7 : frame === 6 ? 12 : frame === 7 ? 6 : 0
  const step = frame === 1 ? 7 : frame === 3 ? -7 : 0
  const [look, lift] = idleGestures(frame)
  const turn = -m.near * look * 4
  if (demon) {
    function paws(s: number) {
      for (const f of [-13,9]) {
        m.beam([f,s*12,24],[f-3,s*16,13],9,ash)
        m.beam([f-3,s*16,13],[f+5+s*step,s*18,3],8,ash)
        m.beam([f+4+s*step,s*18,3],[f+10+s*step,s*18,3],5,brass)
      }
    }
    paws(-m.near)
    m.beam([-20,0,25],[8,0,28],25,ash)
    m.beam([-21,0,40],[5+strike*.3,0,43],24,ash)
    const jaw = frame === 5 ? 13 : frame === 6 ? -3 : 5 + lift * 6
    for (const side of [-m.near,m.near]) {
      m.beam([-9,side*12,28],[25+strike,turn+side*10,26-jaw/3],9,ash)
      m.beam([-10,side*12,39],[25+strike,turn+side*10,36+jaw],10,ash)
      for (let i = 0; i < 5; i++) {
        const f = 5+strike*.7+i*5
        const mouthSide = side*10 + turn*(i+1)/5
        m.beam([f,mouthSide,32+jaw],[f+2,mouthSide,29+jaw],3,ember)
        m.beam([f,mouthSide,29-jaw/3],[f+1,mouthSide,31-jaw/3],2,brass)
      }
      m.volume([-3,turn/2+side*14,40],4,3,ember)
      m.beam([-14,side*10,45],[-20,side*14,60],5,ash)
    }
    paws(m.near)
    return
  }
  function trestle(s: number) {
    const f = s*step, y = s*15
    m.beam([f-12,y,5],[f+14,y,5],10,steel)
    m.beam([f+6,y,10],[11,y,57],7,leather)
    m.beam([f-6,y,10],[-9,y,55],7,leather)
    m.beam([f-8,y,21],[8,y,50],5,teal)
    m.beam([-11,y,35],[10,y,35],4,steel)
  }
  trestle(-m.near)
  m.beam([-9,-17,58],[-9,17,58],7,leather)
  m.beam([11,-17,57],[11,17,57],7,leather)
  m.beam([-13,0,63],[15,0,63],6,brass)
  const pull = strike - lift * 6, rise = lift * 5
  for (const s of [-7,7]) m.beam([0,s,61],[pull,s+turn,45+rise],3,steel)
  m.volume([pull,turn,36+rise],10,13,brass)
  m.volume([pull+2,turn,27+rise],15,7,brass)
  m.volume([pull+5,turn,24+rise],14,4,['#3f2a35','#764529','#b97944'])
  m.volume([pull+7,turn,21+rise],4,3,steel)
  trestle(m.near)
  m.plate([[-9,m.near*16,54],[10,m.near*16,54],[9,m.near*16,44],[0,m.near*16,39],[-8,m.near*16,44]],ink,'#197682')
  m.beam([-5,m.near*17,50],[6,m.near*17,50],2,[brass[0],brass[1],light])
}
