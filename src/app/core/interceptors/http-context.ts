import { HttpContextToken } from '@angular/common/http';

/** L'appelant gère lui-même l'affichage de l'erreur (pas de toast global). */
export const SKIP_ERROR_TOAST = new HttpContextToken<boolean>(() => false);

/** Ne pas tenter de rafraîchir le jeton sur 401 (requête de refresh elle-même). */
export const SKIP_AUTH_REFRESH = new HttpContextToken<boolean>(() => false);
