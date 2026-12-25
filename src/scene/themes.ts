import { blueprintTexture, chartTexture, cuttingMatTexture, planTexture } from './textures'

export interface Theme {
  /** Average colour of the workbench planks. */
  wood: [number, number, number]
  mat: () => import('three').CanvasTexture
  /** Edge of the plate and its two kinds of tiles. */
  plate: [string, string, string]
  key: string
  rim: string
  sky: string
  shade: string
  glow: string
}

/** One look per hall. The machines keep their colours, so they are recognised everywhere. */
export const THEMES: Theme[] = [
  {
    wood: [74, 47, 30],
    mat: blueprintTexture,
    plate: ['#1c2835', '#33475a', '#394f63'],
    key: '#ffe4c4',
    rim: '#9cc3f0',
    sky: '#b9cde4',
    shade: '#17695c',
    glow: '#ffb765',
  },
  {
    wood: [64, 58, 52],
    mat: cuttingMatTexture,
    plate: ['#282624', '#4d4b48', '#575552'],
    key: '#ffe8cc',
    rim: '#bcd6d0',
    sky: '#cfd2cc',
    shade: '#a8421f',
    glow: '#ffc06a',
  },
  {
    wood: [44, 45, 56],
    mat: chartTexture,
    plate: ['#1f1d2b', '#413f57', '#494762'],
    key: '#f4ecff',
    rim: '#a9a4ff',
    sky: '#c3c6ea',
    shade: '#c9c2ac',
    glow: '#ffd59a',
  },
  {
    wood: [58, 40, 34],
    mat: planTexture,
    plate: ['#2a1c17', '#51423a', '#5b4b42'],
    key: '#fff0dc',
    rim: '#e8b48c',
    sky: '#d8c8bc',
    shade: '#d99a1c',
    glow: '#ffc873',
  },
]
