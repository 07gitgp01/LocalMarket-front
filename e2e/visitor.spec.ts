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

    test('catalogue : région, catégorie et tri se combinent dans l\'adresse, puis se retirent', async ({ page }) => {
        await page.goto('/products');
        const region = page.getByRole('combobox', { name: 'Région' });
        await region.selectOption({ label: 'Ouagadougou (Kadiogo)' });
        await expect(page).toHaveURL(/regionId=\d+/);
        const categories = page.getByRole('navigation', { name: 'Catégories', exact: true });
        await categories.getByRole('link').nth(1).click();
        await expect(page).toHaveURL(/category=/);
        await page.getByRole('combobox', { name: 'Trier par' }).selectOption('price_asc');
        await expect(page).toHaveURL(/regionId=\d+.*sort=price_asc|sort=price_asc.*regionId=\d+/);

        // Un lien partagé retrouve la région choisie.
        await page.reload();
        await expect(region.locator('option:checked')).toHaveText('Ouagadougou (Kadiogo)');
        await expect(categories.getByRole('link').nth(1)).toHaveAttribute('aria-current', 'true');

        await page.getByRole('list', { name: 'Filtres actifs' }).getByRole('button', { name: 'Tout effacer' }).click();
        await expect(page).toHaveURL(/\/products$/);
        await expect(region).toHaveValue('');
    });

    test('fiche produit : les frais de livraison suivent la région choisie', async ({ page }) => {
        await page.goto('/products/2');
        await expect(page.getByText('Selon votre région')).toBeVisible();
        await page.getByRole('combobox', { name: 'Frais de livraison' }).selectOption({ label: 'Kadiogo (Ouagadougou)' });
        await expect(page.getByText(/FCFA, à confirmer à la commande/)).toBeVisible();
    });

    test('panier : les articles sont regroupés par boutique', async ({ page }) => {
        const shops: string[] = [];
        for (const id of [1, 2]) {
            await page.goto(`/products/${id}`);
            shops.push((await page.locator('#seller-title').textContent())!.replace(/verified/, '').trim());
            await page.getByRole('button', { name: 'Ajouter au panier', exact: true }).first().click();
        }
        expect(new Set(shops).size).toBe(2);
        await page.goto('/cart');
        const basket = page.getByRole('region', { name: 'Articles du panier' });
        await expect(basket.getByText('2 articles · 2 boutiques')).toBeVisible();
        for (const shop of shops) await expect(basket.getByRole('heading', { level: 3 }).filter({ hasText: shop })).toBeVisible();
    });
});
