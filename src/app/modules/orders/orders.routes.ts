import { Routes } from '@angular/router';
import { OrderListComponent } from './list/order-list.component';
import { OrderDetailComponent } from './detail/order-detail.component';

/** Protégées par l'authGuard posé sur la route parente `orders` (app.routes.ts). */
export const ORDER_ROUTES: Routes = [
    {
        path: '',
        component: OrderListComponent
    },
    {
        path: ':id',
        component: OrderDetailComponent
    }
];
