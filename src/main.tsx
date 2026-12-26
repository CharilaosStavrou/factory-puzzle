import '@fontsource-variable/sofia-sans-extra-condensed/wght.css'
import '@fontsource-variable/sofia-sans-semi-condensed/wght.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import './styles.css'

/** Some lettering is painted into textures, so the fonts come first. A slow network does not block play. */
const fonts = Promise.all(['800 60px Tall', '600 20px Body'].map((f) => document.fonts.load(f))).catch(() => undefined)
const patience = new Promise((done) => setTimeout(done, 1500))

/** The start screen has its own few styles, so those of the game never hold it up. See `vite.config.ts`. */
const sheet = document.querySelector<HTMLLinkElement>('link[media=print]')
const styles = new Promise<void>((done) => {
  if (!sheet || sheet.sheet) done()
  else sheet.onload = sheet.onerror = () => done()
})

void Promise.all([styles, Promise.race([fonts, patience])]).then(() => {
  if (sheet) sheet.media = 'all'
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
})
