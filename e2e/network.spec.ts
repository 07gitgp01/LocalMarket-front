import { CDPSession, Page } from '@playwright/test';
import { ApiOrder, expect, test } from './support/fixtures';
import { chooseAddressAndDelivery, goToCheckout, visibleButton } from './support/checkout';

/**
 * Connexions lentes ou coupées (cible du pilote : téléphones d'entrée de gamme en 3G).
 * Cahier des charges : premier affichage < 5 s en 3G, premier chargement < 250 Ko,
 * toutes les ressources servies par la plateforme.
 */

/** Profil « 3G » (débit et latence typiques d'un réseau mobile chargé), via le protocole Chrome. */
async function emulate3G(page: Page): Promise<CDPSession> {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Network.enable');
    await cdp.send('Network.emulateNetworkConditions', {
        offline: false,
        latency: 300,
        downloadThroughput: (1.6 * 1024 * 1024) / 8,
        uploadThroughput: (750 * 1024) / 8
    });
    return cdp;
}

/** Build de production (fichiers hachés) : seule configuration où les budgets de poids ont un sens. */
async function isProductionBuild(page: Page): Promise<boolean> {
    const html = await (await page.request.get('/')).text();
    return /main-[A-Z0-9]{8}\.js/.test(html);
}

test.describe('Réseau lent ou coupé', () => {
    test('API lente : « Commander » se bloque pendant l\'envoi, un double appui ne crée qu\'une commande', async ({ api, pageAs, sessionFor }) => {
        const customer = await api.newCustomer();
        const product = await api.vendorProductInStock(await sessionFor('vendor'));
        await api.fillCart(customer, product);

        const page = await pageAs(customer);
        let posts = 0;
        await page.route('**/api/v1/orders', async route => {
            if (route.request().method() !== 'POST') return route.continue();
            posts++;
            await new Promise(resolve => setTimeout(resolve, 3_000));
            await route.continue();
        });

        await goToCheckout(page, product.name);
        await chooseAddressAndDelivery(page);
        await page.getByRole('radio', { name: /Paiement à la livraison/ }).check();
        await visibleButton(page, 'Continuer').click();
        const confirm = visibleButton(page, /^Commander · /);
        await confirm.click();

        const busy = page.locator('button[aria-busy="true"]').filter({ hasText: 'Traitement' }).locator('visible=true');
        await expect(busy).toBeDisabled();
        await busy.click({ force: true }).catch(() => undefined);

        await expect(page).toHaveURL(/\/checkout\/success\/\d+$/, { timeout: 15_000 });
        expect(posts).toBe(1);
        const orders = await api.withToken(customer.accessToken).call<{ items: ApiOrder[] }>('GET', '/orders');
        expect(orders.items).toHaveLength(1);
    });

    test('coupure pendant le chargement du catalogue : message clair, puis « Réessayer » fonctionne', async ({ page }) => {
        await page.route('**/api/v1/products?**', route => route.abort('internetdisconnected'));
        await page.goto('/products');
        await expect(page.getByText('Impossible de charger le catalogue.')).toBeVisible();

        await page.unroute('**/api/v1/products?**');
        await page.getByRole('button', { name: 'Réessayer' }).click();
        await expect(page.getByRole('region', { name: 'Résultats' }).getByRole('article').first()).toBeVisible();
    });

    test('3G : l\'accueil s\'affiche en moins de 5 s', async ({ page, browserName }) => {
        test.skip(browserName !== 'chromium', 'Émulation réseau propre à Chrome');
        test.skip(!(await isProductionBuild(page)), 'Mesuré sur le build de production uniquement (pas ng serve)');

        await emulate3G(page);
        const started = Date.now();
        await page.goto('/', { waitUntil: 'commit' });
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 20_000 });
        const firstRender = Date.now() - started;
        expect(firstRender, `premier affichage en ${firstRender} ms`).toBeLessThan(5_000);
    });

    test('premier chargement sous 250 Ko (document, scripts, styles, polices)', async ({ page, browserName }) => {
        test.skip(browserName !== 'chromium', 'Mesure réseau propre à Chrome');
        test.skip(!(await isProductionBuild(page)), 'Mesuré sur le build de production uniquement (pas ng serve)');
        // Mesuré le 18/12/2026 : ~110 Ko de code applicatif, mais ~190 Ko de polices Google
        // (dont la police Material Icons complète, 126 Ko). Retirez test.fail une fois les polices hébergées et allégées.
        test.fail(true, 'Polices Google trop lourdes (Material Icons complète) : budget dépassé');

        const cdp = await page.context().newCDPSession(page);
        await cdp.send('Network.enable');
        const types = new Map<string, string>();
        const sizes: string[] = [];
        let total = 0;
        cdp.on('Network.responseReceived', event => { types.set(event.requestId, `${event.type} ${event.response.url}`); });
        cdp.on('Network.loadingFinished', event => {
            const entry = types.get(event.requestId) ?? '';
            if (/^(Document|Script|Stylesheet|Font) /.test(entry)) {
                total += event.encodedDataLength;
                if (event.encodedDataLength > 20 * 1024) sizes.push(`${Math.round(event.encodedDataLength / 1024)} Ko ${entry}`);
            }
        });
        await page.goto('/');
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        await page.waitForLoadState('networkidle');

        expect(total, `${Math.round(total / 1024)} Ko transférés ; plus gros fichiers :\n${sizes.join('\n')}`).toBeLessThan(250 * 1024);
    });

    test('aucune ressource chargée depuis un site tiers (data des forfaits mobiles)', async ({ page }, testInfo) => {
        // Défaut connu (cahier des charges, P1) : images Unsplash et pravatar, polices Google, tuiles OpenStreetMap.
        // Quand ce sera corrigé, ce test sortira en « expected to fail but passed » : retirez alors test.fail.
        test.fail(true, 'P1 connu : ressources tierces encore chargées');
        const origin = new URL(testInfo.project.use.baseURL ?? 'http://localhost:8080').origin;
        const thirdParty = new Set<string>();
        page.on('request', request => {
            const url = new URL(request.url());
            if (['http:', 'https:'].includes(url.protocol) && url.origin !== origin) thirdParty.add(url.host);
        });
        for (const path of ['/', '/products', '/auth/login', '/regions']) {
            await page.goto(path);
            await page.waitForLoadState('networkidle');
        }
        expect([...thirdParty], `hôtes tiers : ${[...thirdParty].join(', ')}`).toEqual([]);
    });
});
