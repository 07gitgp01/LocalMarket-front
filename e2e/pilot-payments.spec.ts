import { ApiOrder, expect, test } from './support/fixtures';
import { chooseAddressAndDelivery, goToCheckout, visibleButton } from './support/checkout';

/**
 * Moyens de paiement du pilote (Ouagadougou, Bobo-Dioulasso) : Wave et paiement à la livraison.
 * Wave (contrat de la PR back n° 2) : pas de numéro, caisse Wave dans le même onglet (simulée par l'API
 * en sandbox), retour sur /orders?payment=success|error.
 */
test.describe('Pilote — Wave', () => {
    test('paiement annulé dans Wave, puis relancé depuis le détail de la commande et payé', async ({ api, pageAs, sessionFor }) => {
        const customer = await api.newCustomer();
        const product = await api.vendorProductInStock(await sessionFor('vendor'));
        await api.fillCart(customer, product);

        const page = await pageAs(customer);
        await goToCheckout(page, product.name);
        await chooseAddressAndDelivery(page);
        await page.getByRole('radio', { name: /Wave/ }).check();
        await visibleButton(page, 'Continuer').click();
        await expect(page.getByRole('heading', { name: 'Vérifiez votre commande' })).toBeVisible();
        await visibleButton(page, /^Payer · /).click();

        // 1er essai : le client annule dans la caisse Wave.
        await page.getByRole('link', { name: 'Payer avec Wave' }).click();
        await page.getByRole('button', { name: 'Annuler' }).click();
        await expect(page).toHaveURL(/\/orders/);
        await expect(page.getByText('Le paiement n\'a pas abouti.')).toBeVisible();

        const orders = await api.withToken(customer.accessToken).call<{ items: ApiOrder[] }>('GET', '/orders');
        expect(orders.items).toHaveLength(1);
        const order = orders.items[0];
        expect(order.paymentStatus).not.toBe('paid');

        // 2e essai depuis le détail de la commande.
        await page.goto(`/orders/${order.id}`);
        // Depuis le détail, Wave démarre directement (pas d'étape « Lancer le paiement »).
        await page.getByRole('button', { name: 'Payer maintenant' }).click();
        await page.getByRole('link', { name: 'Payer avec Wave' }).click();
        await page.getByRole('button', { name: 'Payer', exact: true }).click();
        // Lancé depuis le détail, Wave renvoie sur ce même détail (/orders/{id}?payment=success).
        await expect(page).toHaveURL(new RegExp(`/orders/${order.id}`));
        await expect(page.getByText('Paiement confirmé.')).toBeVisible();

        const paid = await api.withToken(customer.accessToken).call<ApiOrder>('GET', `/orders/${order.id}`);
        expect(paid.paymentStatus).toBe('paid');

        // L'historique garde la trace de l'annulation puis du succès ; plus rien à payer.
        await page.goto(`/orders/${order.id}`);
        await expect(page.getByText('Paiement Wave annulé')).toBeVisible();
        await expect(page.getByText('Payé', { exact: true }).first()).toBeVisible();
        await expect(page.getByRole('button', { name: 'Payer maintenant' })).toHaveCount(0);
    });

    test('retour sans redirection (application Wave fermée) : « J\'ai payé » vérifie le paiement', async ({ api, pageAs, sessionFor }) => {
        const customer = await api.newCustomer();
        const product = await api.vendorProductInStock(await sessionFor('vendor'));
        const order = await api.placeOrderFor(customer, [product], 'wave');
        expect(order.paymentStatus).not.toBe('paid');

        const page = await pageAs(customer);
        await page.goto(`/orders/${order.id}`);
        await page.getByRole('button', { name: 'Payer maintenant' }).click();
        // Wave ne demande plus de numéro : le client paie dans son application.
        await expect(page.getByRole('textbox', { name: 'Numéro Wave' })).toHaveCount(0);
        await expect(page.getByRole('link', { name: 'Payer avec Wave' })).toBeVisible();
        // En sandbox, la confirmation valide le paiement ; en production, elle interroge Wave.
        await page.getByRole('button', { name: 'J\'ai payé' }).click();
        await expect(page.getByText('Paiement confirmé')).toBeVisible();

        const paid = await api.withToken(customer.accessToken).call<ApiOrder>('GET', `/orders/${order.id}`);
        expect(paid.paymentStatus).toBe('paid');
    });
});

test.describe('Pilote — paiement à la livraison (espèces)', () => {
    test('le colis livré vaut encaissement : le client voit sa commande payée', async ({ api, pageAs, sessionFor }) => {
        const vendor = await sessionFor('vendor');
        const customer = await api.newCustomer();
        const product = await api.vendorProductInStock(vendor);
        const order = await api.placeCashOrder(customer, product);
        expect(order.paymentStatus).not.toBe('paid');

        const page = await pageAs(customer);
        await page.goto(`/orders/${order.id}`);
        await expect(page.getByText('Paiement à la livraison').first()).toBeVisible();
        // Rien à payer en ligne pour les espèces.
        await expect(page.getByRole('button', { name: 'Payer maintenant' })).toHaveCount(0);

        await api.advanceVendorPart(vendor, order.id, 'delivered');
        const delivered = await api.withToken(customer.accessToken).call<ApiOrder>('GET', `/orders/${order.id}`);
        expect(delivered.status).toBe('delivered');
        expect(delivered.paymentStatus).toBe('paid');

        await page.reload();
        await expect(page.getByText('Payé', { exact: true }).first()).toBeVisible();
        // Une commande livrée ne s'annule plus.
        await expect(page.getByRole('button', { name: 'Annuler', exact: true })).toHaveCount(0);
    });

    test('le client annule une commande en attente : le stock est rendu au vendeur', async ({ api, pageAs, sessionFor }) => {
        const vendor = await sessionFor('vendor');
        const customer = await api.newCustomer();
        const product = await api.newVendorProduct(vendor, 10);
        const order = await api.placeCashOrder(customer, product);
        expect((await api.product(product.id)).stock).toBe(9);

        const page = await pageAs(customer);
        await page.goto(`/orders/${order.id}`);
        await page.getByRole('button', { name: 'Annuler', exact: true }).click();
        await page.getByRole('textbox', { name: 'Motif (facultatif)' }).fill('Commande en double');
        await page.getByRole('button', { name: 'Annuler la commande' }).click();
        await page.getByRole('dialog').getByRole('button', { name: 'Annuler la commande' }).click();

        await expect(page.getByText('Commande annulée').first()).toBeVisible();
        const cancelled = await api.withToken(customer.accessToken).call<ApiOrder>('GET', `/orders/${order.id}`);
        expect(cancelled.status).toBe('cancelled');
        expect((await api.product(product.id)).stock).toBe(10);
    });
});
