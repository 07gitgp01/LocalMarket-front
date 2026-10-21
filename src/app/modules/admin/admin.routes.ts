import { Routes } from '@angular/router';

export const ADMIN_ROUTES: Routes = [
    {
        path: '',
        loadComponent: () => import('./dashboard/admin-dashboard.component').then(m => m.AdminDashboardComponent),
        children: [
            { path: '', redirectTo: 'analytics', pathMatch: 'full' },
            {
                path: 'analytics',
                loadComponent: () => import('./dashboard/analytics/admin-analytics.component').then(m => m.AdminAnalyticsComponent)
            },
            {
                path: 'orders',
                loadComponent: () => import('./orders/admin-orders.component').then(m => m.AdminOrdersComponent)
            },
            {
                path: 'payouts',
                loadComponent: () => import('./payouts/admin-payouts.component').then(m => m.AdminPayoutsComponent)
            },
            {
                path: 'users',
                loadComponent: () => import('./dashboard/users/admin-users.component').then(m => m.AdminUsersComponent)
            },
            {
                path: 'products',
                loadComponent: () => import('./dashboard/products/admin-products.component').then(m => m.AdminProductsComponent)
            },
            {
                path: 'vendors',
                loadComponent: () => import('./vendors/list/vendor-list.component').then(m => m.AdminVendorListComponent)
            },
            {
                path: 'regions',
                loadComponent: () => import('./regions/list/region-list.component').then(m => m.RegionListComponent)
            }
        ]
    }
];
