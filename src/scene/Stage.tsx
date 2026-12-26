import { createRoot, extend, useFrame, useThree, type ReconcilerRoot } from '@react-three/fiber'
import { lazy, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { hum, play as sound } from '../audio/sound'
import { cellsOf } from '../sim/grid'
import type { SimEvent } from '../sim/sim'
import type { Piece } from '../sim/types'
import { HOME, levelOf, useGame } from '../store/game'
import { runner } from '../store/runner'
import { FactoryView } from './FactoryView'
import { listenToBoard } from './input'
import { clock, detail } from './kit'
import * as M from './models'
import { Bubbles, FloorMarks } from './Overlays'
import { Particles } from './Particles'
import { perf } from './perf'
import { AutoQuality, dprOf, firstQuality, gpuName } from './quality'
import { paintReflections } from './reflections'
import { camera, Rig } from './Rig'
import { Room } from './Room'
import { worldX, worldZ } from './space'
import { shootThumbs } from '../ui/thumbs'

const Post = lazy(() => import('./Post'))

/**
 * The parts of three.js that the scene is made of. `<Canvas>` of React Three Fiber would register all of
 * the library, and then none of it could be left out of the download.
 */
extend({
  Color: THREE.Color,
  DirectionalLight: THREE.DirectionalLight,
  Fog: THREE.Fog,
  Group: THREE.Group,
  HemisphereLight: THREE.HemisphereLight,
  Mesh: THREE.Mesh,
  MeshBasicMaterial: THREE.MeshBasicMaterial,
  MeshStandardMaterial: THREE.MeshStandardMaterial,
  PlaneGeometry: THREE.PlaneGeometry,
  PointLight: THREE.PointLight,
  SpotLight: THREE.SpotLight,
  Sprite: THREE.Sprite,
  SpriteMaterial: THREE.SpriteMaterial,
})

// There is one scene, and it lives as long as the page.
const canvas = document.createElement('canvas')
let root: ReconcilerRoot<HTMLCanvasElement> | null = null

export function Stage() {
  const box = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const holder = box.current!
    holder.append(canvas)
    if (!root) {
      root = createRoot(canvas)
      const { width, height, top, left } = holder.getBoundingClientRect()
      const { quality, coarse } = useGame.getState()
      void root.configure({
        size: { width, height, top, left },
        shadows: { type: THREE.PCFShadowMap },
        dpr: dprOf(quality, coarse),
        camera: { fov: 27, near: 1, far: 120, position: [0, 10, 10] },
        gl: { antialias: true, powerPreference: 'high-performance', stencil: false },
        onCreated: ({ gl, scene }) => {
          gl.toneMapping = THREE.NeutralToneMapping
          gl.toneMappingExposure = 1.05
          scene.environment = paintReflections(gl)
          scene.environmentIntensity = 0.85
          const { qualitySetting } = useGame.getState()
          if (qualitySetting === 'auto') useGame.setState(firstQuality(gpuName(gl.getContext())))
        },
      })
    }
    const store = root.render(<Scene />)
    const watch = new ResizeObserver(() => {
      const { width, height, top, left } = holder.getBoundingClientRect()
      store.getState().setSize(width, height, top, left)
    })
    watch.observe(holder)
    return () => watch.disconnect()
  }, [])
  return <div className="stage" ref={box} />
}

function Scene() {
  const canvas = useThree((s) => s.gl.domElement)
  const size = useThree((s) => s.size)
  const portrait = size.width < size.height * 0.92
  const quality = useGame((s) => s.quality)
  const dpr = useGame((s) => dprOf(s.quality, s.coarse))
  const setDpr = useThree((s) => s.setDpr)
  useLayoutEffect(() => setDpr(dpr), [dpr, setDpr])
  const [factory, marks, bubbles, particles, auto] = useMemo(
    () => [new FactoryView(), new FloorMarks(), new Bubbles(), new Particles(), new AutoQuality()] as const,
    [],
  )
  const [ready, setReady] = useState(false)
  const frames = useRef(0)
  useEffect(() => listenToBoard(canvas), [canvas])
  useEffect(() => {
    factory.setShadows(quality !== 'low')
    detail.value = quality === 'low' ? 0 : 1
  }, [factory, quality])
  useEffect(() => connectEffects(particles), [particles])
  useEffect(() => {
    if (ready) document.documentElement.dataset.ready = 'true'
  }, [ready])

  useFrame((state, delta) => {
    const frame = Math.max(0, delta)
    // A frozen tab must not replay the time it slept.
    const dt = Math.min(frame, 0.1)
    clock.value += dt
    runner.advance(frame)
    factory.update(dt)
    marks.update(dt)
    bubbles.update(dt)
    sprayMist(particles, dt)
    particles.update(dt, state.camera)
    auto.frame(frame)
    perf.frame(frame, state.gl)
    // By the second frame everything has been drawn once. The pictures for the tray follow a moment later.
    if (frames.current > 4) return
    frames.current++
    if (frames.current === 2) setReady(true)
    if (frames.current === 4) shootThumbs(state.gl, state.scene.environment)
  })

  return (
    <>
      <color attach="background" args={['#0d0805']} />
      <fog attach="fog" args={['#0d0805', 20, 46]} />
      <Rig />
      <Room portrait={portrait} />
      <primitive object={factory.group} />
      <primitive object={marks.mesh} />
      <primitive object={marks.hand} />
      <primitive object={bubbles.group} />
      <primitive object={particles.group} />
      {/* The effects are a large file. They wait until the game itself can be played. */}
      {ready && quality === 'high' && (
        <Suspense fallback={null}>
          <Post />
        </Suspense>
      )}
    </>
  )
}

const centreOf = (p: Piece, along = 0) => {
  const { board } = levelOf(useGame.getState())
  const cells = cellsOf(p)
  const last = cells.at(-1)!
  return [worldX(board, cells[0].x + (last.x - cells[0].x) * along), worldZ(board, cells[0].z + (last.z - cells[0].z) * along)] as const
}

/** Sounds and particles. They listen to the game and never change it. */
function connectEffects(fx: Particles) {
  const crumbs = (p: Piece, n: number, speed: number) => {
    for (const c of cellsOf(p)) {
      const { board } = levelOf(useGame.getState())
      for (let i = 0; i < n; i++) fx.puff(worldX(board, c.x), 0.06, worldZ(board, c.z), speed, '#8c7a66', 0.34, 0.45, 0.2)
    }
  }
  const timers = new Set<number>()
  const later = (fn: () => void, ms: number) => {
    const id = window.setTimeout(() => (timers.delete(id), fn()), ms)
    timers.add(id)
  }

  const offStore = useGame.subscribe((s, prev) => {
    // The factory behind the start screen is quiet.
    if (s.mode !== prev.mode || s.levelIndex !== prev.levelIndex) hum(s.mode === 'run' && s.levelIndex !== HOME)
    if (s.mode === 'result' && prev.mode !== 'result' && s.report && s.report.status !== 'met') sound.lose()
    const c = s.cue
    if (!c || c === prev.cue) return
    if (c.kind === 'draw') return void sound.draw(c.length)
    const hit = c.ids && s.pieces.filter((p) => c.ids!.includes(p.id))
    if (c.kind === 'place') {
      sound.place()
      later(() => {
        hit?.forEach((p) => crumbs(p, 9, 1.6))
        camera.shake = 0.03
      }, 135)
    } else if (c.kind === 'remove') {
      sound.remove()
      const gone = prev.pieces.filter((p) => c.ids!.includes(p.id))
      gone.forEach((p) => crumbs(p, 5, 0.9))
    } else if (c.kind === 'start' || c.kind === 'stop') sound.undo()
    else sound[c.kind]()
  })

  const offRun = runner.listen((events: SimEvent[], sim) => {
    const { speed } = useGame.getState()
    for (const e of events) {
      if (e.type === 'end') {
        if (e.status === 'met') celebrate(fx, firstDock(sim.level.fixed), later)
        continue
      }
      const p = sim.stations[e.station].piece
      if (e.type === 'hit') {
        const [x, z] = centreOf(p)
        sound.hit()
        camera.shake = Math.max(camera.shake, speed > 3 ? 0.006 : 0.016)
        for (let i = 0; i < 9; i++) fx.chip(x, M.BELT_Y + 0.1, z, 2.4, 1.5, i % 3 ? '#ffb45a' : '#fff0c8', 0.034, 0.4)
        for (let i = 0; i < 4; i++) fx.puff(x, M.BELT_Y + 0.05, z, 1.8, '#cbb79c', 0.24, 0.3, 0.1)
      } else if (e.type === 'paint') sound.spray()
      else if (e.type === 'lift') sound.lift()
      else if (e.type === 'pass') sound.scan(true)
      else if (e.type === 'miss') {
        // The old press coughs instead of striking.
        const [x, z] = centreOf(p)
        sound.miss()
        for (let i = 0; i < 7; i++) fx.puff(x, 0.9, z, 0.7, '#54504a', 0.42, 0.8, 1.3)
      } else if (e.type === 'join') {
        const [x, z] = centreOf(p)
        sound.join()
        for (let i = 0; i < 7; i++) fx.chip(x, 0.66, z, 1.5, 1, '#ffd27a', 0.035, 0.35)
      } else if (e.type === 'crack') {
        const [x, z] = centreOf(p)
        sound.scan(false)
        for (let i = 0; i < 6; i++) fx.puff(x, 0.7, z, 0.8, '#ff5a3a', 0.24, 0.45, 0.8)
      } else if (e.type === 'scrap') {
        const [x, z] = centreOf(p)
        sound.scrap()
        for (let i = 0; i < 6; i++) fx.chip(x, 0.35, z, 1, 1.7, M.COPPER, 0.05, 0.45)
      } else if (e.type === 'accept') {
        const [x, z] = centreOf(p)
        sound.accept(e.count, sim.level.docks[p.slot ?? 0].perMinute)
        for (let i = 0; i < 5; i++) fx.chip(x, 0.35, z, 0.9, 2.4, '#ffd27a', 0.04, 0.45)
      } else if (e.type === 'reject') {
        const [x, z] = centreOf(p)
        sound.reject()
        for (let i = 0; i < 4; i++) fx.puff(x, 0.4, z, 0.9, '#7a2f1e', 0.3, 0.5, 0.8)
      }
    }
  })
  return () => {
    offStore()
    offRun()
    timers.forEach(clearTimeout)
  }
}

const firstDock = (fixed: Piece[]) => fixed.find((p) => p.type === 'dock')!

/** Metal shavings in the factory's own colours, thrown up from the dock. */
function celebrate(fx: Particles, dock: Piece, later: (fn: () => void, ms: number) => void) {
  const [x, z] = centreOf(dock)
  const colors = ['#d9a441', M.BLUE, M.RED, M.CREAM, '#1fae95', '#ffd27a']
  sound.win()
  camera.shake = 0.03
  for (let burst = 0; burst < 3; burst++) {
    later(() => {
      for (let i = 0; i < 34; i++) fx.chip(x, 0.6, z, 3.2, 6.4, colors[i % colors.length], 0.12, 1.5)
      for (let i = 0; i < 6; i++) fx.puff(x, 0.5, z, 1.5, '#ffd9a0', 0.6, 0.5, 1)
    }, burst * 190)
  }
}

let owedMist = 0
function sprayMist(fx: Particles, dt: number) {
  const { sim, alpha } = runner
  if (!sim || sim.status !== 'running' || useGame.getState().mode !== 'run') return
  owedMist += dt * 46
  const n = Math.floor(owedMist)
  owedMist -= n
  if (!n) return
  for (const s of sim.stations) {
    if (s.piece.type !== 'painter' || !s.part) continue
    const p = (s.t + alpha) / s.cycle
    if (p < 0.34 || p > 0.68) continue
    const [x, z] = centreOf(s.piece, 0.5)
    for (let i = 0; i < n; i++)
      fx.puff(
        x + (Math.random() - 0.5) * 0.3,
        0.72 - Math.random() * 0.2,
        z + (Math.random() - 0.5) * 0.3,
        0.35,
        '#4d86ff',
        0.26,
        0.4,
        -0.9,
      )
  }
}
