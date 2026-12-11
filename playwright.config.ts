import { defineConfig } from '@playwright/test';

/**
 * Browser checks run against a production build with test hooks enabled
 * (vite build --mode test). Desktop Chromium emulation only: this does not
 * verify iOS Safari, Android GPUs or real touch hardware.
 */
const swiftshader = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'];

export default defineConfig({
  testDir: 'tests/e2e',
  // the cloud test browser draws in software (about 5 frames a second at 1280 x 800 in the larger world),
  // so long journeys with a reload need more than a minute; assertions still fail fast (10 s each)
  timeout: 120_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:4173',
    trace: 'off',
    launchOptions: { args: swiftshader },
  },
  webServer: {
    command: 'npx vite build --mode test && npx vite preview --port 4173 --strictPort',
    url: 'http://localhost:4173',
    reuseExistingServer: false,
    timeout: 120_000,
  },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1280, height: 800 } } },
    { name: 'phone-portrait', use: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 } },
    { name: 'phone-landscape', use: { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 } },
  ],
});
