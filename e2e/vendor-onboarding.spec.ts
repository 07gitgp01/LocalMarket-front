import { Page } from '@playwright/test';
import { PASSWORD, expect, test, uniqueId } from './support/fixtures';

async function searchDirectory(page: Page, shopName: string): Promise<void> {
    await page.goto('/vendors');
    await expect(page.getByRole('heading', { level: 1, name: 'Nos boutiques' })).toBeVisible();
    await page.getByRole('searchbox', { name: 'Rechercher une boutique' }).fill(shopName);
}

test.describe('Inscription vendeur', () => {
    test('boutique en attente, approuvée par l\'admin, puis visible dans l\'annuaire', async ({ page, pageAs }) => {
        const id = uniqueId();
        const shopName = `Boutique E2E ${id}`;
        const email = `e2e.vendeur.${id}@example.com`;

        // 1. Inscription « Vendre »
        await page.goto('/auth/register');
        // Carte radio : le libellé visible porte le clic (le bouton natif est recouvert par l'icône).
        await page.getByText('Ouvrir ma boutique en ligne').click();
        await expect(page.getByRole('radio', { name: /^Vendre/ })).toBeChecked();
        await page.getByRole('textbox', { name: 'Prénom' }).fill('Vendeur');
        await page.getByRole('textbox', { name: 'Nom', exact: true }).fill(`E2E ${id}`);
        await page.getByRole('textbox', { name: 'Téléphone' }).fill('70 12 34 56');
        await page.getByRole('textbox', { name: 'Adresse e-mail' }).fill(email);
        await page.getByRole('textbox', { name: 'Mot de passe', exact: true }).fill(PASSWORD);
        await page.getByRole('textbox', { name: 'Confirmation' }).fill(PASSWORD);
        await page.getByRole('textbox', { name: 'Nom de la boutique' }).fill(shopName);
        await page.getByRole('textbox', { name: 'Numéro CNIB / IFU' }).fill(`B${Date.now()}`.slice(0, 12));
        await page.getByRole('button', { name: 'Créer mon compte' }).click();

        // 2. Espace vendeur : boutique en attente de validation
        await expect(page).toHaveURL(/\/vendor-dashboard/);
        await expect(page.getByText('Boutique en attente de validation par l\'équipe LocalMarket')).toBeVisible();

        // Pas encore publique
        const visitor = await pageAs('customer');
        await searchDirectory(visitor, shopName);
        await expect(visitor.getByText(/0 boutique/)).toBeVisible();
        await expect(visitor.getByRole('link', { name: shopName })).toHaveCount(0);

        // 3. L'admin approuve dans /admin/vendors
        const admin = await pageAs('admin');
        await admin.goto('/admin/vendors');
        await expect(admin.getByRole('heading', { level: 1, name: 'Vendeurs' })).toBeVisible();
        await admin.getByRole('searchbox', { name: 'Rechercher une boutique' }).fill(shopName);
        const row = admin.getByRole('row').filter({ hasText: shopName });
        await expect(row).toBeVisible();
        await expect(row.getByRole('cell', { name: 'En attente' })).toBeVisible();
        await row.getByRole('button', { name: `Approuver ${shopName}` }).click();
        await expect(row.getByRole('cell', { name: 'Active' })).toBeVisible();

        // 4. La boutique devient publique
        await searchDirectory(visitor, shopName);
        const card = visitor.getByRole('heading', { level: 2, name: shopName }).getByRole('link');
        await expect(card).toBeVisible();
        await card.click();
        await expect(visitor).toHaveURL(/\/vendors\/\d+/);
        await expect(visitor.getByRole('heading', { level: 1, name: shopName })).toBeVisible();
    });
});
