import { Page } from '@playwright/test';
import { ACCOUNTS, Api, ApiOrder, OTHER_VENDORS, PASSWORD, cartCount, expect, test } from './support/fixtures';

async function addGuestItemAndOpenCart(page: Page): Promise<void> {
    await page.goto('/products/2');
    await page.getByRole('button', { name: 'Ajouter au panier', exact: true }).first().click();
    await expect.poll(() => cartCount(page)).toBe(1);
    await page.goto('/cart');
}

async function login(page: Page, email: string, password = PASSWORD): Promise<void> {
    await page.getByRole('textbox', { name: 'Adresse e-mail' }).fill(email);
    await page.getByLabel('Mot de passe', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'Se connecter' }).click();
}

async function serverCartProductIds(api: Api, token: string): Promise<number[]> {
    const cart = await api.withToken(token).call<{ items: { productId: number }[] }>('GET', '/cart');
    return cart.items.map(item => item.productId);
}

/** Rôles du pilote : visiteur, client, vendeur, administrateur — accès aux espaces et cloisonnement des données. */
test.describe('Rôles — accès aux espaces', () => {
    test('visiteur : « Commander » demande la connexion, puis revient au tunnel avec le panier invité', async ({ page, api }) => {
        const customer = await api.newCustomer();
        await addGuestItemAndOpenCart(page);

        await page.getByRole('button', { name: 'Commander', exact: true }).locator('visible=true').first().click();
        await expect(page).toHaveURL(/\/auth\/login\?returnUrl=%2Fcheckout$/);
        await login(page, customer.user.email);

        await expect(page).toHaveURL(/\/checkout$/);
        await expect(page.getByRole('heading', { level: 1, name: 'Finaliser la commande' })).toBeVisible();
        await expect.poll(() => serverCartProductIds(api, customer.accessToken)).toContain(2);
    });

    test('visiteur : le panier invité est conservé quand on ouvre directement la page de connexion', async ({ page, api }) => {
        // Bug connu : la page de connexion (sans en-tête) n'instancie pas le service panier,
        // la fusion du panier invité n'a donc pas lieu après un rechargement ou un lien direct.
        test.fail(true, 'Panier invité perdu à la connexion depuis /auth/login chargée directement (F03)');
        const customer = await api.newCustomer();
        await addGuestItemAndOpenCart(page);

        await page.goto('/auth/login');
        await login(page, customer.user.email);
        await expect(page).not.toHaveURL(/\/auth\/login/);
        await expect.poll(() => serverCartProductIds(api, customer.accessToken), { timeout: 5_000 }).toContain(2);
    });

    test('mauvais mot de passe : message d\'erreur, pas de connexion', async ({ page }) => {
        await page.goto('/auth/login');
        await login(page, ACCOUNTS.customer, 'mauvais-mot-de-passe');
        await expect(page.getByRole('alert').filter({ hasText: /./ }).first()).toBeVisible();
        await expect(page).toHaveURL(/\/auth\/login/);
    });

    for (const path of ['/admin', '/vendor-dashboard']) {
        test(`client : ${path} est refusé`, async ({ pageAs }) => {
            const page = await pageAs('customer');
            await page.goto(path);
            await expect(page).toHaveURL(/^https?:\/\/[^/]+\/$/);
            await expect(page).not.toHaveURL(new RegExp(path));
        });
    }

    test('vendeur : l\'administration est refusée, son espace est accessible', async ({ pageAs }) => {
        const page = await pageAs('vendor');
        await page.goto('/admin');
        await expect(page).not.toHaveURL(/\/admin/);
        await page.goto('/vendor-dashboard');
        await expect(page).toHaveURL(/\/vendor-dashboard/);
    });

    test('administrateur : accède au suivi des commandes', async ({ pageAs }) => {
        const page = await pageAs('admin');
        await page.goto('/admin/orders');
        await expect(page.getByRole('heading', { level: 1, name: 'Commandes' })).toBeVisible();
    });
});

test.describe('Rôles — cloisonnement des données (API)', () => {
    test('un client ne voit pas la commande d\'un autre et ne peut pas changer un statut', async ({ api, sessionFor }) => {
        const owner = await api.newCustomer();
        const intruder = await api.newCustomer();
        const product = await api.vendorProductInStock(await sessionFor('vendor'));
        const order = await api.placeCashOrder(owner, product);

        expect(await api.status('GET', `/orders/${order.id}`)).toBe(401);
        expect(await api.withToken(intruder.accessToken).status('GET', `/orders/${order.id}`)).toBe(404);
        expect(await api.withToken(intruder.accessToken).status('POST', `/orders/${order.id}/cancel`, {})).toBe(404);
        expect(await api.withToken(owner.accessToken).status('PATCH', `/orders/${order.id}/status`, { status: 'delivered' })).toBe(403);

        const unchanged = await api.withToken(owner.accessToken).call<ApiOrder>('GET', `/orders/${order.id}`);
        expect(unchanged.status).toBe('pending');
    });

    test('un vendeur ne peut pas faire avancer la commande d\'une autre boutique', async ({ api, sessionFor }, testInfo) => {
        const customer = await api.newCustomer();
        const product = await api.vendorProductInStock(await sessionFor('vendor'));
        const order = await api.placeCashOrder(customer, product);
        const other = await api.login(OTHER_VENDORS[testInfo.project.name as keyof typeof OTHER_VENDORS]);

        expect(await api.withToken(other.accessToken).status('PATCH', `/orders/${order.id}/status`, { status: 'confirmed' })).toBe(403);
        expect(await api.withToken(other.accessToken).status('GET', '/orders/payouts/due')).toBe(403);
    });
});
