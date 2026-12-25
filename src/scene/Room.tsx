import { Environment, Lightformer } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { levelOf, useGame } from '../store/game'
import { kitMaterial } from './kit'
import * as M from './models'
import { basePlate, benchProps, LAMP, lampPosts, MARGIN } from './props'
import { SIGN, worldX, worldZ } from './space'
import { glowTexture, textPlate, woodTexture } from './textures'
import { THEMES } from './themes'
import type { Piece } from '../sim/types'

const TABLE_Y = -0.28

const roomMaterial = kitMaterial()

/** Reflections are painted once from a few soft boxes, so no image has to be downloaded. */
function Reflections() {
  return (
    <Environment frames={1} resolution={256} environmentIntensity={0.85}>
      <color attach="background" args={['#0b0908']} />
      <Lightformer form="rect" intensity={7} color="#ffd6a0" position={[-5, 6, 3]} scale={[5, 2.2, 1]} target={[0, 0, 0]} />
      <Lightformer form="rect" intensity={2.4} color="#9fc4e6" position={[6, 4, -5]} scale={[7, 2, 1]} target={[0, 0, 0]} />
      <Lightformer form="rect" intensity={1.6} color="#ffe9cc" position={[0, 7, -2]} scale={[8, 0.7, 1]} target={[0, 0, 0]} />
      <Lightformer form="circle" intensity={9} color="#ffb765" position={[4, 3, 6]} scale={1.1} target={[0, 0, 0]} />
      <Lightformer form="rect" intensity={0.5} color="#6a4a33" position={[0, -3, 0]} rotation-x={Math.PI / 2} scale={[14, 14, 1]} />
    </Environment>
  )
}

export function Room({ portrait }: { portrait: boolean }) {
  const level = useGame(levelOf)
  const quality = useGame((s) => s.quality)
  const { board, hall } = level
  const theme = THEMES[hall]
  // Everything but the plate is arranged around the camera, not around the grid.
  const halfW = (portrait ? board.rows : board.cols) / 2 + MARGIN
  const halfD = (portrait ? board.cols : board.rows) / 2 + MARGIN

  const wood = useMemo(() => {
    const t = woodTexture(theme.wood)
    t.repeat.set(4, 4)
    return t
  }, [theme])
  const print = useMemo(() => theme.mat(), [theme])
  useEffect(
    () => () => {
      wood.dispose()
      print.dispose()
    },
    [wood, print],
  )
  const plate = useMemo(() => basePlate(board, level.aisles, theme.plate), [board, level, theme])
  const tools = useMemo(() => benchProps(halfW, halfD, hall), [halfW, halfD, hall])
  const lampsX = useMemo(() => [-0.52, 0.52].map((f) => f * (halfW - MARGIN)), [halfW])
  const lampZ = -halfD + MARGIN * 0.45
  const lamps = useMemo(() => lampPosts(lampsX, lampZ, theme.shade), [lampsX, lampZ, theme])
  const glow = useMemo(glowTexture, [])
  useEffect(() => () => plate.dispose(), [plate])
  useEffect(() => () => tools.dispose(), [tools])

  const shadowSize = quality === 'high' ? 2048 : 1024
  const key = useRef<THREE.SpotLight>(null)
  const target = useMemo(() => new THREE.Object3D(), [])
  useEffect(() => {
    // The shadow map keeps its first size unless it is thrown away.
    const map = key.current?.shadow
    map?.map?.dispose()
    if (map) map.map = null
  }, [shadowSize])

  return (
    <>
      <Reflections />
      <group rotation-y={portrait ? -Math.PI / 2 : 0}>
        <primitive object={target} />
        <spotLight
          ref={key}
          target={target}
          position={[-4.6, 9.5, 3.4]}
          color={theme.key}
          intensity={5.4}
          decay={0}
          angle={0.62}
          penumbra={0.9}
          castShadow={quality !== 'low'}
          shadow-mapSize={[shadowSize, shadowSize]}
          shadow-bias={-0.0004}
          shadow-normalBias={0.02}
          shadow-radius={5}
          shadow-camera-near={4}
          shadow-camera-far={18}
        />
        <directionalLight position={[5, 5, -6]} color={theme.rim} intensity={1.1} />
        <directionalLight position={[3, 4, 8]} color="#ffe9d2" intensity={0.55} />
        <hemisphereLight color={theme.sky} groundColor="#4a3222" intensity={0.95} />

        <mesh rotation-x={-Math.PI / 2} position-y={TABLE_Y} receiveShadow>
          <planeGeometry args={[44, 44]} />
          <meshStandardMaterial map={wood} bumpMap={wood} bumpScale={1.4} roughness={0.52} metalness={0.02} />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0.05]} position={[0.25, TABLE_Y + 0.004, 0.12]} receiveShadow>
          <planeGeometry args={[halfW * 2 + 1.7, halfD * 2 + 1.7]} />
          <meshStandardMaterial map={print} roughness={0.85} polygonOffset polygonOffsetFactor={-2} />
        </mesh>
        <mesh geometry={tools} material={roomMaterial} castShadow receiveShadow />
        <mesh geometry={lamps} material={roomMaterial} castShadow />
        {lampsX.map((x) => (
          <group key={x} position={[x, 0, lampZ + LAMP.reach]}>
            <sprite position-y={LAMP.y - 0.02} scale={0.9}>
              <spriteMaterial map={glow} color={theme.glow} opacity={0.55} blending={THREE.AdditiveBlending} depthWrite={false} />
            </sprite>
            {/* The pool of light on the floor. Painted, so phones pay nothing for it. */}
            <mesh rotation-x={-Math.PI / 2} position={[0, 0.006, 0.12]} scale={[2.6, 2.2, 1]}>
              <planeGeometry />
              <meshBasicMaterial
                map={glow}
                color={theme.glow}
                transparent
                opacity={0.3}
                blending={THREE.AdditiveBlending}
                depthWrite={false}
              />
            </mesh>
            {quality === 'high' && (
              <pointLight position={[0, LAMP.y - 0.1, 0.1]} color={theme.glow} intensity={1.7} distance={3} decay={1.6} />
            )}
          </group>
        ))}
        <NamePlate name={level.name} z={halfD - MARGIN / 2} />
      </group>
      <mesh geometry={plate} material={roomMaterial} castShadow receiveShadow />
      {level.fixed.map((p) => p.type === 'dock' && <DockSign key={`${level.id}${p.id}`} dock={p} portrait={portrait} />)}
    </>
  )
}

const FONT = '"Sofia Sans Extra Condensed Variable", "Sofia Sans Semi Condensed Variable", sans-serif'

/** The level name on a brass strip, screwed to the front edge of the plate. */
function NamePlate({ name, z }: { name: string; z: number }) {
  const plate = useMemo(() => textPlate(512, 72), [])
  useEffect(() => {
    plate.draw((g, w, h) => {
      g.fillStyle = '#c99a45'
      g.fillRect(0, 0, w, h)
      g.fillStyle = '#2a1c0b'
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.font = `700 52px ${FONT}`
      g.fillText(name, w / 2, h / 2 + 4)
      for (const x of [22, w - 22]) {
        g.beginPath()
        g.arc(x, h / 2, 9, 0, 7)
        g.fill()
      }
    })
  }, [name, plate])
  return (
    <mesh rotation-x={-Math.PI / 2} position={[0, -0.018, z]} receiveShadow>
      <planeGeometry args={[1.75, 0.246]} />
      <meshStandardMaterial map={plate.texture} metalness={0.75} roughness={0.36} />
    </mesh>
  )
}

/** A counter beside the dock: what is ordered, and how many have arrived. It stands outside the floor. */
function DockSign({ dock, portrait }: { dock: Piece; portrait: boolean }) {
  const level = useGame(levelOf)
  const slot = dock.slot ?? 0
  const delivered = useGame((s) => s.live.delivered[slot] ?? 0)
  const showing = useGame((s) => s.mode !== 'build')
  const plate = useMemo(() => textPlate(384, 148), [])
  const frame = useMemo(() => M.dockSign(), [])
  const group = useRef<THREE.Group>(null)
  const bump = useRef(0)

  useEffect(() => {
    const { wants, perMinute } = level.docks[slot]
    const made = showing ? delivered : 0
    if (made) bump.current = 1
    plate.draw((g, w, h) => {
      g.fillStyle = '#0c0f12'
      g.fillRect(0, 0, w, h)
      // A small picture of the goods, in the ordered colours.
      const ink = (paint?: string) => (paint === 'blue' ? '#3d78ff' : '#f0914a')
      g.fillStyle = ink(wants.paint)
      g.beginPath()
      g.roundRect(28, 50, 66, 60, 9)
      g.fill()
      g.fillStyle = wants.shape === 'crate' ? ink(wants.lid) : 'rgba(255,255,255,.28)'
      if (wants.shape === 'crate') g.fillRect(20, 34, 82, 18)
      else g.fillRect(28, 62, 66, 7)
      if (wants.shape === 'crate') {
        g.fillStyle = '#d9a441'
        for (const x of [40, 72]) g.fillRect(x, 32, 9, 78)
      }
      g.textBaseline = 'middle'
      g.textAlign = 'left'
      g.font = `800 112px ${FONT}`
      g.fillStyle = made >= perMinute ? '#7df0a8' : '#ffd27a'
      const a = String(made)
      g.fillText(a, 122, h / 2 + 8)
      const at = 122 + g.measureText(a).width
      g.font = `700 66px ${FONT}`
      g.fillStyle = '#a58a5c'
      g.fillText(`/${perMinute}`, at + 10, h / 2 + 22)
    })
  }, [plate, level, slot, delivered, showing])

  useFrame((_, dt) => {
    bump.current *= Math.exp(-dt * 9)
    const g = group.current
    if (g) g.scale.setScalar(1 + bump.current * 0.09)
  })

  // Docks stand at the right edge. Seen from there on tall screens, the sign is behind the dock.
  const x = worldX(level.board, dock.x) + SIGN[portrait ? 'tall' : 'wide'].out
  return (
    <group position={[x, 0, worldZ(level.board, dock.z)]} rotation-y={portrait ? -Math.PI / 2 : 0}>
      <group ref={group} position={[0, SIGN[portrait ? 'tall' : 'wide'].up, 0]}>
        <mesh geometry={frame} material={roomMaterial} castShadow />
        <mesh position={[0, 1.24, 0.058]}>
          <planeGeometry args={[0.84, 0.32]} />
          <meshBasicMaterial map={plate.texture} toneMapped={false} />
        </mesh>
      </group>
    </group>
  )
}
