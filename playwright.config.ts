import { defineConfig } from '@playwright/test';

/**
 * Tests de bout en bout (Playwright) contre la stack Docker déjà lancée
 * (front nginx sur :8080 → API /api/v1), avec RATE_LIMIT_ENABLED=false.
 * Navigateur : le Chrome installé (`channel: 'chrome'`), aucun téléchargement.
 */
export default defineConfig({
    testDir: './e2e',
    outputDir: './e2e/.results',
    timeout: 60_000,
    expect: { timeout: 10_000 },
    fullyParallel: true,
    forbidOnly: !!process.env['CI'],
    retries: 1,
    workers: process.env['CI'] ? 2 : undefined,
    reporter: [['list'], ['html', { outputFolder: './e2e/.report', open: 'never' }]],
    use: {
        baseURL: process.env['E2E_BASE_URL'] ?? 'http://localhost:8080',
        channel: 'chrome',
        locale: 'fr-FR',
        timezoneId: 'Africa/Ouagadougou',
        trace: 'on-first-retry',
        screenshot: 'only-on-failure',
        // Le service worker (build de production) mettrait en cache l'application entre les tests.
        serviceWorkers: 'block'
    },
    projects: [
        {
            name: 'desktop',
            use: { viewport: { width: 1366, height: 900 } }
        },
        {
            name: 'mobile',
            use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }
        }
    ]
});
