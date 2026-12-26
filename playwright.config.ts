import { defineConfig, devices } from '@playwright/test'

/** The browser tests run against the production build, never the dev server. */
export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  workers: 4,
  fullyParallel: true,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:4173',
    // No graphics card is needed: Chromium draws WebGL on the processor.
    launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] },
  },
  projects: [
    { name: 'laptop', use: { viewport: { width: 1280, height: 720 } } },
    { name: 'phone', use: { ...devices['iPhone 13'], defaultBrowserType: 'chromium', deviceScaleFactor: 1 } },
    // A phone on its side has its own layout.
    {
      name: 'phone-sideways',
      use: { ...devices['iPhone 13 landscape'], defaultBrowserType: 'chromium', deviceScaleFactor: 1 },
      grep: /start screen|panels never|level 1 |hints come|lost run|longest verdict/,
    },
  ],
  webServer: { command: 'npm run build && npm run preview', url: 'http://localhost:4173', reuseExistingServer: true, timeout: 120_000 },
})
