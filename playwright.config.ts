import { defineConfig, devices } from '@playwright/test';

// Run smoke and compatibility tests against built SSG pages.
// Run pnpm run build first; preview requires existing build output.
const port = 3000;

export default defineConfig({
  testDir: 'e2e',
  timeout: 30_000,
  fullyParallel: true,
  retries: process.env.CI ? 1 : 0,
  use: {
    baseURL: `http://localhost:${port}`,
    trace: 'on-first-retry',
    launchOptions: {
      args: [
        '--enable-unsafe-webgpu',
        ...(process.platform === 'linux'
          ? [
              '--enable-features=Vulkan',
              '--use-vulkan=swiftshader',
              '--use-angle=swiftshader',
              '--disable-gpu-watchdog',
            ]
          : []),
      ],
    },
  },
  webServer: {
    command: 'pnpm exec vike preview',
    url: `http://localhost:${port}`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
