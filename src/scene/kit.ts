import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

export interface Finish {
  color: string
  rough: number
  metal: number
  /** How strongly the surface lights itself. */
  glow?: number
  /** Bare metal showing on the edges, 0 to 1. */
  wear?: number
}

type V3 = [number, number, number]

/**
 * Builds one merged mesh out of simple solids. Colour, roughness, metalness and glow are stored per
 * vertex, so a whole machine is a single draw call with a single shared material.
 */
export class Kit {
  private list: THREE.BufferGeometry[] = []

  add(source: THREE.BufferGeometry, f: Finish, at: V3 = [0, 0, 0], rot: V3 = [0, 0, 0], scale: V3 = [1, 1, 1]) {
    const g = source.index ? source.toNonIndexed() : source
    const n = g.attributes.position.count
    const normal = g.attributes.normal
    const base = new THREE.Color(f.color)
    const edge = base.clone().lerp(new THREE.Color('#e9e2d6'), 0.55)
    const color = new Float32Array(n * 3)
    const surf = new Float32Array(n * 3)
    const c = new THREE.Color()
    for (let i = 0; i < n; i++) {
      // On a rounded box, a normal that is not along an axis belongs to a bevel.
      const flat = Math.max(Math.abs(normal.getX(i)), Math.abs(normal.getY(i)), Math.abs(normal.getZ(i)))
      const worn = (f.wear ?? 0) * THREE.MathUtils.smoothstep(1 - flat, 0.02, 0.25)
      c.copy(base)
        .lerp(edge, worn)
        .toArray(color, i * 3)
      surf[i * 3] = f.rough * (1 - worn * 0.3)
      surf[i * 3 + 1] = f.metal + (1 - f.metal) * worn * 0.4
      surf[i * 3 + 2] = f.glow ?? 0
    }
    const out = new THREE.BufferGeometry()
    out.setAttribute('position', g.attributes.position.clone())
    out.setAttribute('normal', normal.clone())
    out.setAttribute('color', new THREE.BufferAttribute(color, 3))
    out.setAttribute('aSurf', new THREE.BufferAttribute(surf, 3))
    out.applyMatrix4(
      new THREE.Matrix4().compose(
        new THREE.Vector3(...at),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)),
        new THREE.Vector3(...scale),
      ),
    )
    this.list.push(out)
    return this
  }

  box(size: V3, f: Finish, at: V3 = [0, 0, 0], r = 0.03, rot: V3 = [0, 0, 0]) {
    const radius = Math.min(r, ...size.map((s) => s / 2 - 0.001))
    const g = radius < 0.006 ? new THREE.BoxGeometry(...size) : new RoundedBoxGeometry(...size, radius > 0.045 ? 3 : 1, radius)
    return this.add(g, f, at, rot)
  }

  cyl(rTop: number, rBottom: number, h: number, f: Finish, at: V3 = [0, 0, 0], rot: V3 = [0, 0, 0], sides = 20) {
    return this.add(new THREE.CylinderGeometry(rTop, rBottom, h, sides), f, at, rot)
  }

  /** A lathe profile gives knobs, domes and bulbs without visible facets. */
  lathe(points: [number, number][], f: Finish, at: V3 = [0, 0, 0], rot: V3 = [0, 0, 0], sides = 24) {
    return this.add(
      new THREE.LatheGeometry(
        points.map(([x, y]) => new THREE.Vector2(x, y)),
        sides,
      ),
      f,
      at,
      rot,
    )
  }

  tube(points: V3[], r: number, f: Finish) {
    const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)))
    return this.add(new THREE.TubeGeometry(curve, 14, r, 7), f)
  }

  build() {
    const g = mergeGeometries(this.list)
    g.computeBoundingSphere()
    return g
  }
}

const NOISE = /* glsl */ `
float fpHash(vec3 p){ p = fract(p*.3183099+.1); p *= 17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float fpNoise(vec3 x){ vec3 i=floor(x), f=fract(x); f=f*f*(3.-2.*f);
  return mix(mix(mix(fpHash(i),fpHash(i+vec3(1,0,0)),f.x),mix(fpHash(i+vec3(0,1,0)),fpHash(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(fpHash(i+vec3(0,0,1)),fpHash(i+vec3(1,0,1)),f.x),mix(fpHash(i+vec3(0,1,1)),fpHash(i+vec3(1,1,1)),f.x),f.y),f.z); }
`

/** The shared machine material: reads the per-vertex finish and an optional per-instance highlight. */
export function kitMaterial(params: THREE.MeshStandardMaterialParameters = {}) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1, ...params })
  m.onBeforeCompile = (s) => {
    s.uniforms.uTime = clock
    s.uniforms.uDetail = detail
    s.vertexShader = s.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute vec3 aSurf; varying vec3 vSurf; varying vec3 vKitPos; varying float vHeat;
        #ifdef USE_INSTANCING
          attribute float iHeat;
        #endif`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vSurf = aSurf; vKitPos = position; vHeat = 0.;
        #ifdef USE_INSTANCING
          vHeat = iHeat;
        #endif`,
      )
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>\nuniform float uTime; uniform float uDetail; varying vec3 vSurf; varying vec3 vKitPos; varying float vHeat;\n${NOISE}`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `float grime = .5;
        if (uDetail > .5) grime = fpNoise(vKitPos*11.)*.6 + fpNoise(vKitPos*37.)*.4;
        float roughnessFactor = clamp(vSurf.x + (grime-.5)*.13, .06, 1.);
        diffuseColor.rgb *= .9 + .16*grime;`,
      )
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vSurf.y;')
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        totalEmissiveRadiance += vColor.rgb * vSurf.z;
        if (vHeat < -.001) {
          // Selected: a bright edge all around.
          float edge = pow(1. - saturate(dot(normal, normalize(vViewPosition))), 1.8);
          totalEmissiveRadiance += vec3(.75, .92, 1.) * -vHeat * (.07 + edge * 1.3);
        }
        if (vHeat > .001) {
          float rim = pow(1. - saturate(dot(normal, normalize(vViewPosition))), 1.6);
          // Blue paint would turn purple under the glow, so it is left out.
          float take = 1. - step(vColor.r * 1.6 + .1, vColor.b);
          totalEmissiveRadiance += vec3(1., .34, .04) * vHeat * take * (.10 + rim * 1.7) * (.72 + .28*sin(uTime*5.));
        }`,
      )
  }
  m.customProgramCacheKey = () => 'kit'
  return m
}

/** Shared by all shaders. Advanced once per frame. */
export const clock = { value: 0 }
/** Surface grime. Off on low quality, where every pixel counts. */
export const detail = { value: 1 }

/** Rubber with printed arrows. Each instance scrolls on its own, so a blocked belt really stops. */
export function beltMaterial() {
  const m = new THREE.MeshStandardMaterial({ color: '#23262a', roughness: 0.82, metalness: 0 })
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nattribute vec2 aBelt; attribute vec4 iScroll; varying vec2 vBelt; varying vec4 vScroll;',
      )
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBelt = aBelt; vScroll = iScroll;')
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec2 vBelt; varying vec4 vScroll;\n${NOISE}`)
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float along = vBelt.x - vScroll.x;
        float rib = smoothstep(.30, .5, abs(fract(along*12.) - .5));
        float run = along*2. + abs(vBelt.y)*1.5;
        float chev = fract(run);
        // Measured before the wrap, or every repeat would leave a dotted seam.
        float aa = min(fwidth(run)*1.2, .2);
        float arrow = smoothstep(.0, aa, chev-.36) * (1.-smoothstep(.0, aa, chev-.60)) * (1.-smoothstep(.20,.215,abs(vBelt.y)));
        // Where a belt meets a machine that runs at another speed, the print fades out instead of being cut.
        arrow *= mix(1., smoothstep(.02, .34, vBelt.x), vScroll.z) * mix(1., smoothstep(.02, .34, 1.-vBelt.x), vScroll.w);
        float dirt = fpNoise(vec3(along*9., vBelt.y*14., 3.));
        diffuseColor.rgb *= .75 + .5*dirt - .45*rib;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.62,.50,.27)*(.65+.5*dirt), arrow*vScroll.y);`,
      )
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(normal + vec3(0., 0., rib*.35));')
  }
  m.customProgramCacheKey = () => 'belt'
  return m
}

/** Parts: bare copper until the paint line, which runs across the part as it passes the spray. */
export function partMaterial() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 1 })
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nattribute vec3 aSurf; varying vec3 vSurf; attribute vec4 iPaint; varying vec4 vPaint; varying vec3 vPartPos;',
      )
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPaint = iPaint; vPartPos = position; vSurf = aSurf;')
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec4 vPaint; varying vec3 vPartPos; varying vec3 vSurf;\n${NOISE}`)
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float wet = smoothstep(-.012, .012, vPartPos.x - vPaint.w + (fpNoise(vPartPos*24.)-.5)*.05);
        diffuseColor.rgb = mix(diffuseColor.rgb, vPaint.rgb * (.55 + .45*vSurf.z), wet);`,
      )
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(vSurf.x + (fpNoise(vPartPos*30.)-.5)*.12, .2, wet);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = mix(vSurf.y, .0, wet);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vPaint.rgb * wet * .05;')
  }
  m.customProgramCacheKey = () => 'part'
  return m
}

/**
 * Sweeps a cross-section (lateral, height) along a path. Used for belts and rails, straight and
 * curved, so both have the same profile. `aBelt` holds the distance along and the lateral offset.
 */
export function sweep(section: [number, number][], path: 'straight' | 'left' | 'right', segments: number, from = 0, to = 1) {
  const pos: number[] = []
  const nor: number[] = []
  const belt: number[] = []
  const point = (t: number, side: number, y: number): V3 => {
    if (path === 'straight') return [t - 0.5, y, side]
    // Quarter turn around the tile corner. `left` comes from -z, `right` from +z; both leave at +x.
    const s = path === 'left' ? 1 : -1
    const a = (t * Math.PI) / 2
    const r = 0.5 + side * s
    return [0.5 - Math.cos(a) * r, y, s * (-0.5 + Math.sin(a) * r)]
  }
  for (let i = 0; i < segments; i++) {
    const t0 = from + ((to - from) * i) / segments
    const t1 = from + ((to - from) * (i + 1)) / segments
    for (let j = 0; j < section.length - 1; j++) {
      const [s0, y0] = section[j]
      const [s1, y1] = section[j + 1]
      const quad = [point(t0, s0, y0), point(t1, s0, y0), point(t1, s1, y1), point(t0, s1, y1)]
      const uv = [
        [t0, s0],
        [t1, s0],
        [t1, s1],
        [t0, s1],
      ]
      const len = Math.hypot(s1 - s0, y1 - y0)
      const ns = (y0 - y1) / len
      const ny = (s1 - s0) / len
      const normalAt = (t: number, s: number, y: number): V3 => {
        const a = point(t, s, y)
        const b = point(t, s + 0.01, y)
        return [((b[0] - a[0]) / 0.01) * ns, ny, ((b[2] - a[2]) / 0.01) * ns]
      }
      const ns4 = [normalAt(t0, s0, y0), normalAt(t1, s0, y0), normalAt(t1, s1, y1), normalAt(t0, s1, y1)]
      for (const k of [0, 2, 1, 0, 3, 2]) {
        pos.push(...quad[k])
        nor.push(...ns4[k])
        belt.push(uv[k][0], uv[k][1])
      }
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
  g.setAttribute('aBelt', new THREE.Float32BufferAttribute(belt, 2))
  return g
}
