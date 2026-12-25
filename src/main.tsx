import '@fontsource-variable/sofia-sans-extra-condensed/wght.css'
import '@fontsource-variable/sofia-sans-semi-condensed/wght.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import './styles.css'

const FACES = ['800 60px "Sofia Sans Extra Condensed Variable"', '600 20px "Sofia Sans Semi Condensed Variable"']

/** Some lettering is painted into textures, so the fonts come first. A slow network does not block play. */
const fonts = Promise.all(FACES.map((f) => document.fonts.load(f))).catch(() => undefined)
const patience = new Promise((done) => setTimeout(done, 1500))

void Promise.race([fonts, patience]).then(() => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
})
