import { Routes } from '@angular/router';

import { VendorDashboardComponent } from './vendor-dashboard.component';
import { VendorShopStore } from './vendor-shop.store';
import { VendorHomeComponent } from './home/vendor-home.component';
import { VendorAnalyticsComponent } from './analytics/vendor-analytics.component';
import { VendorProductsComponent } from './products/vendor-products.component';
import { ProductFormComponent } from './products/product-form.component';
import { VendorOrdersComponent } from './orders/vendor-orders.component';
import { VendorEarningsComponent } from './earnings/vendor-earnings.component';
import { VendorProfileComponent } from './profile/vendor-profile.component';
import { VendorSupportComponent } from './support/vendor-support.component';

export const VENDOR_DASHBOARD_ROUTES: Routes = [
    {
        path: '',
        component: VendorDashboardComponent,
        providers: [VendorShopStore],
        children: [
            { path: '', component: VendorHomeComponent, title: 'Espace vendeur — LocalMarket' },
            { path: 'analytics', component: VendorAnalyticsComponent, title: 'Statistiques — LocalMarket' },
            { path: 'products', component: VendorProductsComponent, title: 'Mes produits — LocalMarket' },
            { path: 'products/new', component: ProductFormComponent, title: 'Nouveau produit — LocalMarket' },
            { path: 'products/:id/edit', component: ProductFormComponent, title: 'Modifier le produit — LocalMarket' },
            { path: 'orders', component: VendorOrdersComponent, title: 'Commandes — LocalMarket' },
            { path: 'earnings', component: VendorEarningsComponent, title: 'Revenus — LocalMarket' },
            { path: 'profile', component: VendorProfileComponent, title: 'Ma boutique — LocalMarket' },
            { path: 'support', component: VendorSupportComponent, title: 'Aide & support — LocalMarket' },
        ]
    }
];
