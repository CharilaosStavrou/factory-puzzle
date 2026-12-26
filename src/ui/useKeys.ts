import { useEffect } from 'react'
import { wakeSound } from '../audio/sound'
import { actions, HOME, isEditing, levelOf, useGame, type Tool } from '../store/game'
import { maker } from '../store/maker'

export function useKeys() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const s = useGame.getState()
      if (s.panel || s.levelIndex === HOME) return
      wakeSound()
      // Someone moving between buttons with Tab wants Space to press the button.
      if (e.code === 'Space' && e.target instanceof HTMLButtonElement) return
      const command = e.ctrlKey || e.metaKey
      const key = e.key.toLowerCase()
      if (command && key === 'z') {
        if (e.shiftKey) actions.redo()
        else actions.undo()
      } else if (command && key === 'y') actions.redo()
      else if (command || e.altKey) return
      else if (e.code === 'Space') {
        // In the editor there is nothing to run until the level is being solved.
        if (isEditing(s)) maker.solve()
        else if (s.mode === 'run' || s.mode === 'result') actions.stop()
        else actions.play()
      } else if (key === 'r') actions.rotate()
      else if (key === 'delete' || key === 'backspace') {
        if (s.selected !== null) actions.remove(s.selected)
      } else if (key === 'escape') {
        actions.cancelBelt()
        actions.cancelGhost()
        actions.chooseTool(null)
      } else if (/^[1-9]$/.test(key)) {
        const tool = isEditing(s) ? undefined : levelOf(s).tray[Number(key) - 1]
        if (!tool) return
        actions.chooseTool(tool as Tool)
      } else return
      e.preventDefault()
    }
    // A mouse click leaves the focus on the button, and then Space would press it again instead of
    // starting the line. Clicks from the keyboard have no pointer and report 0.
    const onClick = (e: MouseEvent) => {
      if (e.detail > 0 && document.activeElement instanceof HTMLButtonElement) document.activeElement.blur()
    }
    addEventListener('keydown', onKey)
    addEventListener('click', onClick)
    return () => {
      removeEventListener('keydown', onKey)
      removeEventListener('click', onClick)
    }
  }, [])
}
