import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';

/** Sous-ensemble de la Network Information API (Chrome Android, absente sur iOS). */
interface NetworkInformationLike extends EventTarget {
    effectiveType?: 'slow-2g' | '2g' | '3g' | '4g';
    saveData?: boolean;
    downlink?: number;
}

/**
 * État du réseau pour adapter l'interface aux mobiles d'entrée de gamme et aux
 * connexions lentes (pilote Ouagadougou / Bobo-Dioulasso) :
 * - `online` : faux dès que le navigateur perd la connexion ;
 * - `constrained` : économiseur de données activé ou réseau 2G → images allégées.
 */
@Injectable({ providedIn: 'root' })
export class NetworkService {
    private readonly connection = readConnection();

    readonly online = signal(typeof navigator === 'undefined' ? true : navigator.onLine);
    readonly saveData = signal(false);
    readonly effectiveType = signal<string | null>(null);

    /** Économiseur de données ou réseau 2G : on sert les miniatures plutôt que les images pleine taille. */
    readonly constrained = computed(() => this.saveData() || this.effectiveType() === '2g' || this.effectiveType() === 'slow-2g');

    constructor() {
        this.readConnectionState();
        if (typeof window === 'undefined') return;

        const setOnline = () => this.online.set(true);
        const setOffline = () => this.online.set(false);
        const onChange = () => this.readConnectionState();
        window.addEventListener('online', setOnline);
        window.addEventListener('offline', setOffline);
        this.connection?.addEventListener('change', onChange);

        inject(DestroyRef).onDestroy(() => {
            window.removeEventListener('online', setOnline);
            window.removeEventListener('offline', setOffline);
            this.connection?.removeEventListener('change', onChange);
        });
    }

    private readConnectionState(): void {
        this.saveData.set(!!this.connection?.saveData);
        this.effectiveType.set(this.connection?.effectiveType ?? null);
    }
}

function readConnection(): NetworkInformationLike | null {
    if (typeof navigator === 'undefined') return null;
    return (navigator as Navigator & { connection?: NetworkInformationLike }).connection ?? null;
}
