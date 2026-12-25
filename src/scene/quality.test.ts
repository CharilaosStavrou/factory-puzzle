import { describe, expect, it } from 'vitest'
import type { Quality } from '../store/game'
import { AutoQuality, stepDown } from './quality'

/** Plays out several measurements on a device whose frame rate depends on the setting. */
function settle(fpsOf: (q: Quality, coarse: boolean) => number, target: number) {
  const auto = new AutoQuality()
  let now = { quality: 'high' as Quality, coarse: false }
  for (let i = 0; i < 8; i++) now = auto.judge(fpsOf(now.quality, now.coarse), target, now) ?? now
  return now
}

describe('automatic quality', () => {
  it('leaves a fast device alone', () => {
    expect(settle(() => 60, 60)).toEqual({ quality: 'high', coarse: false })
  })
  it('steps down only as far as needed', () => {
    expect(settle((q) => ({ high: 21, medium: 55, low: 60 })[q], 60)).toEqual({ quality: 'medium', coarse: false })
  })
  it('ends at a coarser picture on a very slow device', () => {
    expect(settle((q, coarse) => ({ high: 4, medium: 7, low: coarse ? 24 : 12 })[q], 60)).toEqual({ quality: 'low', coarse: true })
  })
  it('takes the step back when a battery saver caps the frame rate', () => {
    expect(settle(() => 30, 60)).toEqual({ quality: 'high', coarse: false })
  })
  it('has a bottom', () => {
    expect(stepDown({ quality: 'low', coarse: true })).toBeNull()
  })
})
