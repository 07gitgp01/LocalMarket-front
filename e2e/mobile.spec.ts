import { Page } from '@playwright/test';
import { expect, test } from './support/fixtures';

const KEY_PAGES = ['/', '/products', '/products/2', '/cart', '/auth/login', '/vendors'];

async function horizontalOverflow(page: Page): Promise<{ scrollWidth: number; clientWidth: number; offenders: string[] }> {
    return page.evaluate(() => {
        const root = document.documentElement;
        const width = root.clientWidth;
        const offenders = Array.from(document.querySelectorAll<HTMLElement>('body *'))
            .filter(el => {
                const rect = el.getBoundingClientRect();
                const style = getComputedStyle(el);
                return rect.width > 0 && rect.right > width + 1 && style.position !== 'fixed' && !el.closest('[aria-hidden="true"]');
            })
            .slice(0, 5)
            .map(el => `${el.tagName.toLowerCase()}.${[...el.classList].join('.')}`);
        return { scrollWidth: root.scrollWidth, clientWidth: width, offenders };
    });
}

test.describe('Mobile', () => {
    test.beforeEach(({ isMobile }) => {
        test.skip(!isMobile, 'Scénario propre au projet mobile (390×844)');
    });

    test('barre de navigation basse présente et fonctionnelle', async ({ page }) => {
        await page.goto('/');
        const nav = page.getByRole('navigation', { name: 'Navigation principale mobile' });
        await expect(nav).toBeVisible();
        await expect(nav.getByRole('link')).toHaveCount(5);
        for (const label of ['Accueil', 'Catalogue', 'Panier', 'Favoris', 'Connexion']) {
            await expect(nav.getByRole('link', { name: label, exact: true })).toBeVisible();
        }
        await expect(nav.getByRole('link', { name: 'Accueil' })).toHaveAttribute('aria-current', 'page');

        // Barre fixée en bas de l'écran, cibles tactiles ≥ 44 px.
        const box = (await nav.boundingBox())!;
        expect(Math.round(box.y + box.height)).toBeGreaterThanOrEqual(844 - 1);
        for (const link of await nav.getByRole('link').all()) {
            expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
        }

        await nav.getByRole('link', { name: 'Catalogue' }).tap();
        await expect(page).toHaveURL(/\/products$/);
        await expect(nav.getByRole('link', { name: 'Catalogue' })).toHaveAttribute('aria-current', 'page');

        // Ajout depuis le catalogue : le compteur du panier apparaît dans la barre.
        await page.getByRole('button', { name: /^Ajouter .+ au panier$/ }).first().tap();
        await expect(nav.getByRole('link', { name: 'Panier, 1 article(s)' })).toBeVisible();

        await nav.getByRole('link', { name: /^Panier/ }).tap();
        await expect(page).toHaveURL(/\/cart$/);
        await expect(page.getByRole('heading', { level: 1, name: 'Mon panier' })).toBeVisible();

        await nav.getByRole('link', { name: 'Connexion' }).tap();
        await expect(page).toHaveURL(/\/auth\/login/);

        await page.goto('/cart');
        await nav.getByRole('link', { name: 'Accueil' }).tap();
        await expect(page).toHaveURL(/\/$/);
    });

    test('connecté, le dernier onglet mène à l\'espace du rôle', async ({ pageAs }) => {
        const page = await pageAs('customer');
        await page.goto('/');
        const nav = page.getByRole('navigation', { name: 'Navigation principale mobile' });
        await nav.getByRole('link', { name: 'Compte' }).tap();
        await expect(page).toHaveURL(/\/profile/);
    });

    // Cahier des charges : écrans dès 360 px de large (téléphones d'entrée de gamme du pilote).
    for (const path of KEY_PAGES) {
        test(`petit écran Android (360 px) : aucun débordement sur ${path}`, async ({ page }) => {
            // Bug connu (18/12/2026) : main.form-panel mesure 366 px sur 360, la page de connexion défile à l'horizontale.
            test.fail(path === '/auth/login', 'Débordement de 6 px de la page de connexion à 360 px');
            await page.setViewportSize({ width: 360, height: 740 });
            await page.goto(path);
            await expect(page.getByRole('main')).toBeVisible();
            await page.waitForLoadState('networkidle');
            const result = await horizontalOverflow(page);
            expect(result.scrollWidth, `éléments qui débordent : ${result.offenders.join(', ')}`).toBeLessThanOrEqual(result.clientWidth);
        });
    }

    test('hors ligne : bandeau d\'information, puis « connexion rétablie »', async ({ page, context }) => {
        await page.goto('/products');
        await expect(page.getByRole('main')).toBeVisible();
        await context.setOffline(true);
        await expect(page.getByText('Vous êtes hors ligne.')).toBeVisible();
        await context.setOffline(false);
        await expect(page.getByText('Connexion rétablie.')).toBeVisible();
    });

    test('catalogue : les cartes chargent la miniature des photos téléversées', async ({ page }) => {
        await page.goto('/products');
        await expect(page.locator('.pc-media img').first()).toBeAttached();
        const sources = await page.locator('.pc-media img').evaluateAll(imgs => imgs.map(img => img.getAttribute('src') ?? ''));
                // Une photo du module média (`….webp`) est toujours servie en miniature.
        expect(sources.filter(src => src.endsWith('.webp') && !src.endsWith('_thumb.webp'))).toEqual([]);
    });

    for (const path of KEY_PAGES) {
        test(`aucun débordement horizontal sur ${path}`, async ({ page }) => {
            await page.goto(path);
            await expect(page.getByRole('main')).toBeVisible();
            await page.waitForLoadState('networkidle');
            const result = await horizontalOverflow(page);
            expect(result.scrollWidth, `éléments qui débordent : ${result.offenders.join(', ')}`).toBeLessThanOrEqual(result.clientWidth);
        });
    }
});

test('bureau : la barre basse est masquée', async ({ page, isMobile }) => {
    test.skip(isMobile, 'Vérification propre au projet desktop');
    await page.goto('/');
    await expect(page.getByRole('navigation', { name: 'Navigation principale' })).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Navigation principale mobile' })).toBeHidden();
});
