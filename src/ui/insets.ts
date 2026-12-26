import { useEffect } from 'react'
import { view } from '../scene/space'
import { levelOf, useGame } from '../store/game'

/**
 * Tells the camera which screen edges are covered. Panels mark themselves with `data-edge`, and the
 * camera keeps the whole board clear of them.
 */
export function useInsets() {
  const mode = useGame((s) => s.mode)
  const hintsOpen = useGame((s) => s.hintsOpen)
  const level = useGame(levelOf)
  useEffect(() => {
    const measure = () => {
      const insets = { top: 0, right: 0, bottom: 0, left: 8 }
      for (const el of document.querySelectorAll<HTMLElement>('[data-edge]')) {
        // Marked elements never move themselves, only their contents do, so this is the final place.
        const r = el.getBoundingClientRect()
        // On a laptop the plan stands beside the board, everything else at the top is above it.
        if (el.dataset.edge === 'top' && r.top > 80 && r.right < innerWidth / 3) insets.left = r.right
        else if (el.dataset.edge === 'top') insets.top = Math.max(insets.top, r.bottom)
        else if (r.height === 0) continue
        else if (r.left > innerWidth / 2) insets.right = innerWidth - r.left
        else insets.bottom = innerHeight - r.top
      }
      view.insets = { ...insets, top: insets.top + 6, right: insets.right + 8, bottom: insets.bottom + 10 }
    }
    measure()
    const watch = new ResizeObserver(measure)
    document.querySelectorAll('[data-edge]').forEach((el) => watch.observe(el))
    addEventListener('resize', measure)
    return () => {
      watch.disconnect()
      removeEventListener('resize', measure)
    }
  }, [mode, hintsOpen, level.id])
}
