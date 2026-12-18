import { ApiOrder, expect, test } from './support/fixtures';
import { chooseAddressAndDelivery, goToCheckout, visibleButton } from './support/checkout';

/**
 * Moyens de paiement du pilote (Ouagadougou, Bobo-Dioulasso) : Wave et paiement à la livraison.
 * En sandbox, un numéro qui finit par 0000 simule un solde insuffisant.
 */
test.describe('Pilote — Wave', () => {
    test('solde insuffisant refusé, puis réessai avec un autre numéro et commande payée', async ({ api, pageAs, sessionFor }) => {
        const customer = await api.newCustomer();
        const product = await api.vendorProductInStock(await sessionFor('vendor'));
        await api.fillCart(customer, product);

        const page = await pageAs(customer);
        await goToCheckout(page, product.name);
        await chooseAddressAndDelivery(page);

        await page.getByRole('radio', { name: /Wave/ }).check();
        const phone = page.getByRole('textbox', { name: 'Numéro Wave' });
        // Numéro invalide : on ne peut pas continuer.
        await phone.fill('12');
        await phone.blur();
        await expect(visibleButton(page, 'Continuer')).toBeDisabled();
        await phone.fill('+226 70 00 00 00');
        await visibleButton(page, 'Continuer').click();
        await expect(page.getByRole('heading', { name: 'Vérifiez votre commande' })).toBeVisible();
        await visibleButton(page, /^Payer · /).click();

        await expect(page.getByRole('heading', { name: 'Paiement Wave' })).toBeVisible();
        await expect(page.getByText('Le paiement n\'a pas abouti')).toBeVisible();
        await expect(page.getByRole('alert').filter({ hasText: 'Solde insuffisant' })).toBeVisible();

        await page.getByRole('textbox', { name: 'Numéro Wave' }).fill('+226 76 11 22 33');
        await page.getByRole('button', { name: 'Réessayer' }).click();
        // Wave : pas d'OTP, validation dans l'application puis confirmation.
        await expect(page.getByRole('textbox', { name: /Code de confirmation/ })).toHaveCount(0);
        await page.getByRole('button', { name: 'J\'ai validé sur mon téléphone' }).click();

        await expect(page).toHaveURL(/\/checkout\/success\/\d+$/);
        const orderId = Number(page.url().split('/').pop());
        const order = await api.withToken(customer.accessToken).call<ApiOrder>('GET', `/orders/${orderId}`);
        expect(order.paymentStatus).toBe('paid');

        // L'historique garde la trace de l'échec puis du succès.
        await page.goto(`/orders/${orderId}`);
        await expect(page.getByText('Solde insuffisant (simulation)')).toBeVisible();
        await expect(page.getByText('Payé', { exact: true }).first()).toBeVisible();
        await expect(page.getByRole('button', { name: 'Payer maintenant' })).toHaveCount(0);
    });

    test('paiement repris plus tard depuis le détail de la commande', async ({ api, pageAs, sessionFor }) => {
        const customer = await api.newCustomer();
        const product = await api.vendorProductInStock(await sessionFor('vendor'));
        const order = await api.placeOrderFor(customer, [product], 'wave');
        expect(order.paymentStatus).not.toBe('paid');

        const page = await pageAs(customer);
        await page.goto(`/orders/${order.id}`);
        await page.getByRole('button', { name: 'Payer maintenant' }).click();
        // Le numéro de l'adresse de livraison est proposé par défaut.
        await expect(page.getByRole('textbox', { name: 'Numéro Wave' })).toHaveValue('+226 70 11 22 33');
        await page.getByRole('button', { name: 'Lancer le paiement' }).click();
        await page.getByRole('button', { name: 'J\'ai validé sur mon téléphone' }).click();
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
