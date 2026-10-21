import { Routes } from '@angular/router';

export const PROFILE_ROUTES: Routes = [
    {
        path: '',
        loadComponent: () => import('./profile.component').then(m => m.ProfileComponent),
        children: [
            { path: '', redirectTo: 'info', pathMatch: 'full' },
            {
                path: 'info',
                loadComponent: () => import('./details/profile-details.component').then(m => m.ProfileDetailsComponent)
            },
            {
                path: 'addresses',
                loadComponent: () => import('./addresses/addresses.component').then(m => m.AddressesComponent)
            },
            {
                path: 'orders',
                loadComponent: () => import('../orders/list/order-list.component').then(m => m.OrderListComponent)
            },
            {
                path: 'wishlist',
                loadComponent: () => import('./wishlist/wishlist.component').then(m => m.WishlistComponent)
            },
            {
                path: 'reviews',
                loadComponent: () => import('./reviews/reviews.component').then(m => m.ReviewsComponent)
            },
            {
                path: 'notifications',
                loadComponent: () => import('./notifications/notifications.component').then(m => m.NotificationsComponent)
            }
        ]
    }
];
