import { Api, ApiOrder, OTHER_VENDORS, Session, expect, test } from './support/fixtures';

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Second vendeur (autre boutique), propre au projet courant (desktop / mobile). */
async function otherVendor(api: Api, projectName: string): Promise<Session> {
    return api.login(projectName === 'mobile' ? OTHER_VENDORS.mobile : OTHER_VENDORS.desktop);
}

/** Commande « paiement à la livraison » répartie sur deux boutiques. */
async function multiShopOrder(api: Api, vendorA: Session, vendorB: Session) {
    const customer = await api.newCustomer();
    const [productA, productB] = await Promise.all([api.vendorProductInStock(vendorA), api.vendorProductInStock(vendorB)]);
    const order = await api.placeCashOrderFor(customer, [productA, productB]);
    expect(order.vendorOrders, 'une sous-commande par boutique').toHaveLength(2);
    return { customer, order };
}

function shopOf(order: ApiOrder, vendorId: number): string {
    const sub = order.vendorOrders!.find(vo => vo.vendorId === vendorId);
    expect(sub?.shopName, `sous-commande de la boutique ${vendorId}`).toBeTruthy();
    return sub!.shopName!;
}

async function vendorIdOf(api: Api, vendor: Session): Promise<number> {
    return (await api.withToken(vendor.accessToken).call<{ vendorId: number }>('GET', '/orders/vendor/earnings')).vendorId;
}

test.describe('Commandes multi-boutiques', () => {
    test('un vendeur expédie sa part : le client voit 2 colis aux statuts différents', async ({ api, pageAs, sessionFor }, testInfo) => {
        const vendorA = await sessionFor('vendor');
        const vendorB = await otherVendor(api, testInfo.project.name);
        const { customer, order } = await multiShopOrder(api, vendorA, vendorB);
        const [idA, idB] = await Promise.all([vendorIdOf(api, vendorA), vendorIdOf(api, vendorB)]);
        const shopA = shopOf(order, idA);
        const shopB = shopOf(order, idB);

        // Le vendeur A ne voit que sa partie, avec sa commission et son net, puis l'expédie.
        const vendorPage = await pageAs('vendor');
        await vendorPage.goto('/vendor-dashboard/orders');
        await vendorPage.getByRole('searchbox', { name: 'Rechercher une commande' }).fill(order.orderNumber);
        const card = vendorPage.getByRole('article', { name: order.orderNumber });
        await expect(card).toBeVisible();
        await expect(card.getByText(/Commission LocalMarket \(\d/)).toBeVisible();
        await expect(card.getByText('Net à recevoir')).toBeVisible();
        await expect(card.getByRole('button', { name: /^Annuler ma partie de la commande/ })).toBeVisible();
        for (const [action, label] of [['Confirmer', 'Confirmée'], ['Préparer', 'En préparation'], ['Expédier', 'Expédiée']]) {
            await card.getByRole('button', { name: action, exact: true }).click();
            await expect(card.getByText(label, { exact: true })).toBeVisible();
        }
        // Expédiée : la part ne peut plus être annulée.
        await expect(card.getByRole('button', { name: /^Annuler ma partie/ })).toHaveCount(0);

        // Le client : 2 colis, l'un expédié, l'autre en attente.
        const page = await pageAs(customer);
        await page.goto(`/orders/${order.id}`);
        await expect(page.getByRole('heading', { level: 2, name: 'Vos colis (2)' })).toBeVisible();
        const parcelA = page.getByRole('article', { name: shopA });
        const parcelB = page.getByRole('article', { name: shopB });
        await expect(parcelA.locator('.status-pill')).toHaveText('Expédié');
        await expect(parcelB.locator('.status-pill')).toHaveText('En attente');
        await expect(parcelA.getByRole('list', { name: /^Suivi du colis/ }).locator('[aria-current="step"]')).toContainText('Expédié');
        await expect(page.getByText('1 colis expédié sur 2', { exact: false }).first()).toBeVisible();

        // Liste « Mes commandes » : nombre de boutiques et résumé des colis.
        await page.goto('/orders');
        await expect(page.getByRole('link', {
            name: new RegExp(`^Commande ${escape(order.orderNumber)}, En attente, 2 boutiques, 1 colis expédié sur 2`)
        })).toBeVisible();
    });

    test('l\'admin reverse le solde disponible d\'une boutique', async ({ api, pageAs, sessionFor }, testInfo) => {
        const vendorA = await sessionFor('vendor');
        const vendorB = await otherVendor(api, testInfo.project.name);
        const { order } = await multiShopOrder(api, vendorA, vendorB);
        // Chaque vendeur livre sa part : le paiement à la livraison est encaissé à la remise du dernier colis.
        await api.advanceVendorPart(vendorA, order.id, 'delivered');
        await api.advanceVendorPart(vendorB, order.id, 'delivered');
        const vendorBId = await vendorIdOf(api, vendorB);
        const shopB = shopOf(order, vendorBId);

        const page = await pageAs('admin');
        await page.goto('/admin/payouts');
        await expect(page.getByRole('heading', { level: 1, name: 'Reversements' })).toBeVisible();

        // Espèces : la vente n'est reversable qu'une fois l'argent remis par le livreur (remise de caisse).
        const cash = page.getByRole('table', { name: 'Colis payés en espèces, pas encore remis par le livreur' });
        for (const parcel of order.vendorOrders!) {
            await cash.getByRole('checkbox', { name: `Remise du colis ${parcel.number}` }).check();
        }
        await page.getByRole('button', { name: /^Enregistrer la remise · [\d\s  ]+ FCFA$/ }).click();
        await page.getByRole('dialog').getByRole('button', { name: 'Oui, argent reçu' }).click();
        await expect(page.getByText(/Remise enregistrée : 2 colis/)).toBeVisible();
        for (const parcel of order.vendorOrders!) {
            await expect(page.getByRole('checkbox', { name: `Remise du colis ${parcel.number}` })).toHaveCount(0);
        }

        const before = await api.withToken(vendorB.accessToken)
            .call<{ available: number; paidOut: number }>('GET', '/orders/vendor/earnings');
        expect(before.available, 'solde disponible après livraison, encaissement et remise de caisse').toBeGreaterThan(0);
        await expect(page.getByText('Total à reverser')).toBeVisible();
        const payButton = page.getByRole('button', { name: new RegExp(`^Reverser [\\d\\s  ]+ FCFA à ${escape(shopB)}$`) });
        await expect(payButton).toBeVisible();
        await payButton.click();

        const dialog = page.getByRole('dialog');
        await expect(dialog.getByRole('heading', { name: `Reverser à ${shopB}` })).toBeVisible();
        await expect(dialog.getByRole('radio', { name: 'Mobile money' })).toBeChecked();
        const note = `OM-E2E-${Date.now()}`;
        await dialog.getByRole('textbox', { name: /^Note/ }).fill(note);
        // Sans confirmation explicite du montant, rien n'est enregistré.
        await dialog.getByRole('button', { name: 'Enregistrer le reversement' }).click();
        await expect(dialog.getByRole('alert')).toContainText('Cochez la confirmation');
        await dialog.getByRole('checkbox', { name: /^Je confirme le reversement de/ }).check();
        await dialog.getByRole('button', { name: 'Enregistrer le reversement' }).click();
        await expect(dialog).toBeHidden();

        await expect(page.getByText('Reversement enregistré')).toBeVisible();
        await expect(payButton).toHaveCount(0);

        // Historique filtré sur la boutique : le reversement y figure avec sa note.
        await page.getByRole('combobox', { name: 'Filtrer par boutique' }).selectOption({ label: shopB });
        await expect(page.getByRole('table', { name: 'Historique des reversements' }).getByText(note)).toBeVisible();

        const after = await api.withToken(vendorB.accessToken)
            .call<{ available: number; paidOut: number }>('GET', '/orders/vendor/earnings');
        expect(after.available).toBe(0);
        expect(after.paidOut).toBeGreaterThanOrEqual(before.paidOut + before.available);

        // Côté vendeur : page « Revenus » avec l'historique du reversement.
        const vendorPage = await pageAs(vendorB);
        await vendorPage.goto('/vendor-dashboard/earnings');
        await expect(vendorPage.getByRole('heading', { level: 1, name: 'Revenus' })).toBeVisible();
        await expect(vendorPage.getByText('Disponible au reversement')).toBeVisible();
        await expect(vendorPage.getByRole('table', { name: 'Reversements reçus' }).getByText(note)).toBeVisible();
    });
});
