import { ApiOrder, expect, makePng, test, uniqueId } from './support/fixtures';

test.describe('Vendeur', () => {
    test('crée un produit avec une photo téléversée, visible dans « Mes produits » et au catalogue', async ({ api, pageAs, sessionFor }) => {
        const name = `Fonio E2E ${uniqueId()}`;
        const page = await pageAs('vendor');
        await page.goto('/vendor-dashboard/products/new');
        await expect(page.getByRole('heading', { level: 1, name: 'Nouveau produit' })).toBeVisible();

        await page.getByRole('textbox', { name: 'Nom du produit' }).fill(name);
        await page.getByRole('textbox', { name: 'Description' }).fill('Fonio décortiqué de test, cultivé sans engrais chimique.');
        await page.getByRole('combobox', { name: 'Catégorie' }).click();
        await page.getByRole('option').first().click();
        await page.getByRole('spinbutton', { name: 'Prix (FCFA)' }).fill('1750');
        await page.getByRole('spinbutton', { name: 'Stock' }).fill('40');

        // Téléversement réel (POST /media/images) d'un PNG généré en mémoire.
        const chooser = page.waitForEvent('filechooser');
        await page.getByRole('button', { name: 'Choisir des photos' }).click();
        await (await chooser).setFiles({ name: 'fonio.png', mimeType: 'image/png', buffer: makePng() });
        const photos = page.getByRole('group', { name: 'Photos du produit' });
        const preview = photos.getByRole('img', { name: /Photos du produit : photo 1/ });
        await expect(preview).toHaveAttribute('src', /\/media\//);
        await expect(photos.getByText('1/10')).toBeVisible();

        await page.getByRole('button', { name: 'Créer le produit' }).click();
        await expect(page).toHaveURL(/\/vendor-dashboard\/products$/);
        await expect(page.getByRole('heading', { level: 1, name: 'Mes produits' })).toBeVisible();

        await page.getByRole('main').getByRole('searchbox', { name: /Rechercher un produit/ }).fill(name);
        const row = page.getByRole('row').filter({ hasText: name });
        await expect(row).toBeVisible();
        await expect(row.locator('img')).toHaveAttribute('src', /\/media\//);
        await expect(row.getByRole('link', { name: `Voir ${name}` })).toBeVisible();

        // Visible au catalogue public.
        await page.goto(`/products?q=${encodeURIComponent(name)}`);
        const card = page.getByRole('region', { name: 'Résultats' }).getByRole('article').filter({ hasText: name });
        await expect(card).toBeVisible();
        await card.getByRole('link', { name }).click();
        await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
        await expect(page.getByRole('img', { name }).first()).toHaveAttribute('src', /\/media\//);

        // Nettoyage : le produit de test ne reste pas au catalogue de démo.
        const productId = page.url().split('/').pop();
        await api.withToken((await sessionFor('vendor')).accessToken).call('DELETE', `/products/${productId}`);
    });

    test('fait progresser une commande de « En attente » à « Livrée »', async ({ api, pageAs, sessionFor }) => {
        const vendor = await sessionFor('vendor');
        const customer = await api.newCustomer();
        const product = await api.vendorProductInStock(vendor);
        const order = await api.placeCashOrder(customer, product);

        const page = await pageAs('vendor');
        await page.goto('/vendor-dashboard/orders');
        await expect(page.getByRole('heading', { level: 1, name: 'Commandes' })).toBeVisible();
        await page.getByRole('searchbox', { name: 'Rechercher une commande' }).fill(order.orderNumber);
        const card = page.getByRole('article', { name: order.orderNumber });
        await expect(card).toBeVisible();
        await expect(card.getByText('En attente', { exact: true })).toBeVisible();

        const steps: [string, string, string][] = [
            ['Confirmer', 'Confirmée', 'confirmed'],
            ['Préparer', 'En préparation', 'processing'],
            ['Expédier', 'Expédiée', 'shipped'],
            ['Marquer livrée', 'Livrée', 'delivered']
        ];
        for (const [action, label] of steps) {
            await card.getByRole('button', { name: action, exact: true }).click();
            await expect(card.getByText(label, { exact: true })).toBeVisible();
        }
        await expect(card.getByRole('button', { name: /^(Confirmer|Préparer|Expédier|Marquer livrée)$/ })).toHaveCount(0);

        const final = await api.withToken(customer.accessToken).call<ApiOrder>('GET', `/orders/${order.id}`);
        expect(final.status).toBe(steps[steps.length - 1][2]);
    });
});
