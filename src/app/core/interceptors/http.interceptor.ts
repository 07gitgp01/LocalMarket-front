import { HttpErrorResponse, HttpInterceptorFn, HttpRequest } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, switchMap, throwError } from 'rxjs';
import { ApiService } from '../services/api.service';
import { AuthService } from '../services/auth.service';
import { NotificationService } from '../services/notification.service';
import { SKIP_AUTH_REFRESH, SKIP_ERROR_TOAST } from './http-context';
import { ApiError } from '@shared/models/common.model';

/** Message lisible à partir d'une erreur HTTP de l'API. */
export function apiErrorMessage(error: unknown): string {
    if (!(error instanceof HttpErrorResponse)) return 'Une erreur inattendue est survenue';
    if (error.status === 0) return 'Connexion impossible. Vérifiez votre réseau.';
    const body = error.error as Partial<ApiError> | null;
    if (body?.message) return body.message;
    if (error.status >= 500) return 'Le service est momentanément indisponible. Réessayez dans un instant.';
    return `Erreur ${error.status}`;
}

export function apiErrorCode(error: unknown): string | undefined {
    return error instanceof HttpErrorResponse ? (error.error as Partial<ApiError> | null)?.code : undefined;
}

/**
 * - Ajoute le jeton uniquement aux appels vers notre API (jamais aux services tiers).
 * - Sur 401 : tente un refresh unique puis rejoue la requête ; sinon déconnecte.
 * - Affiche l'erreur dans un toast, sauf si l'appelant a demandé SKIP_ERROR_TOAST.
 */
export const httpInterceptor: HttpInterceptorFn = (req, next) => {
    const api = inject(ApiService);
    const auth = inject(AuthService);
    const notification = inject(NotificationService);

    if (!api.isApiUrl(req.url)) {
        return next(req);
    }

    const withToken = (request: HttpRequest<unknown>, token: string | null) =>
        token ? request.clone({ setHeaders: { Authorization: `Bearer ${token}` } }) : request;

    return next(withToken(req, auth.getAccessToken())).pipe(
        catchError((error: unknown) => {
            if (
                error instanceof HttpErrorResponse &&
                error.status === 401 &&
                !req.context.get(SKIP_AUTH_REFRESH) &&
                auth.isAuthenticated()
            ) {
                return auth.refreshAccessToken().pipe(
                    switchMap(token => next(withToken(req, token))),
                    catchError(refreshError => {
                        auth.logout({ silent: true });
                        notification.warning('Votre session a expiré, veuillez vous reconnecter');
                        return throwError(() => refreshError);
                    })
                );
            }
            return throwError(() => error);
        }),
        catchError((error: unknown) => {
            const unauthorizedHandled = error instanceof HttpErrorResponse && error.status === 401 && auth.isAuthenticated() === false;
            if (!req.context.get(SKIP_ERROR_TOAST) && !unauthorizedHandled && error instanceof HttpErrorResponse) {
                notification.error(apiErrorMessage(error));
            }
            return throwError(() => error);
        })
    );
};
