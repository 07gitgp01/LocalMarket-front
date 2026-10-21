import { cartCount, expect, test } from './support/fixtures';

test.describe('Visiteur', () => {
    test('recherche « mil », ouvre une fiche et ajoute au panier invité', async ({ page }) => {
        await page.goto('/');
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        const before = await cartCount(page);
        expect(before).toBe(0);

        // Recherche depuis l'en-tête (champ dédié sous l'en-tête sur mobile).
        const search = page.getByRole('searchbox', { name: 'Rechercher des produits' });
        await search.fill('mil');
        await search.press('Enter');

        await expect(page).toHaveURL(/\/products\?.*q=mil/);
        await expect(page.getByRole('heading', { level: 1, name: 'Résultats pour « mil »' })).toBeVisible();
        const results = page.getByRole('region', { name: 'Résultats' }).getByRole('article');
        await expect(results.first()).toBeVisible();
        await expect(results.first().getByRole('heading', { level: 3 })).toContainText(/mil/i);

        // Fiche produit
        const productLink = results.first().getByRole('heading', { level: 3 }).getByRole('link');
        const productName = (await productLink.textContent())!.trim();
        await productLink.click();
        await expect(page).toHaveURL(/\/products\/[^/?]+$/);
        await expect(page.getByRole('heading', { level: 1, name: productName })).toBeVisible();

        await page.getByRole('button', { name: 'Ajouter au panier', exact: true }).first().click();
        await expect.poll(() => cartCount(page)).toBe(before + 1);

        // Panier invité persistant (localStorage), retrouvé sur la page panier.
        const guest = await page.evaluate(() => JSON.parse(localStorage.getItem('lm.guestCart') ?? '[]'));
        expect(guest).toHaveLength(1);
        await page.goto('/cart');
        await expect(page.getByRole('region', { name: 'Articles du panier' }).getByRole('link', { name: productName })).toBeVisible();
        expect(await cartCount(page)).toBe(1);
    });
});
