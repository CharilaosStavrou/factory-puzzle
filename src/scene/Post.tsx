import { Bloom, EffectComposer, N8AO, SMAA, TiltShift2, ToneMapping, Vignette } from '@react-three/postprocessing'
import { ToneMappingMode } from 'postprocessing'

/** Only loaded on high quality: contact shadows, lamp glow and the shallow focus of a macro lens. */
export default function Post() {
  return (
    <EffectComposer multisampling={0} enableNormalPass={false}>
      <N8AO aoRadius={0.55} distanceFalloff={0.6} intensity={2.6} quality="medium" halfRes color="#0a0503" />
      <Bloom mipmapBlur intensity={0.55} luminanceThreshold={1.05} luminanceSmoothing={0.25} radius={0.72} />
      <TiltShift2 blur={0.04} />
      <ToneMapping mode={ToneMappingMode.NEUTRAL} />
      <Vignette offset={0.24} darkness={0.5} />
      <SMAA />
    </EffectComposer>
  )
}
