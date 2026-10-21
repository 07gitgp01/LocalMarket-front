import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpContext, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '@environments/environment';

export type QueryParams = Record<string, string | number | boolean | (string | number)[] | null | undefined>;

export interface RequestOptions {
    context?: HttpContext;
}

/**
 * Accès HTTP à l'API LocalMarket (/api/v1).
 * Les paramètres `undefined`, `null` ou vides sont ignorés ; les tableaux sont joints par des virgules.
 */
@Injectable({ providedIn: 'root' })
export class ApiService {
    private readonly http = inject(HttpClient);
    readonly baseUrl = environment.apiUrl;

    get<T>(path: string, params: QueryParams = {}, options: RequestOptions = {}): Observable<T> {
        return this.http.get<T>(this.url(path), { params: toHttpParams(params), ...options });
    }

    post<T>(path: string, body: unknown = {}, options: RequestOptions = {}): Observable<T> {
        return this.http.post<T>(this.url(path), body, options);
    }

    patch<T>(path: string, body: unknown = {}, options: RequestOptions = {}): Observable<T> {
        return this.http.patch<T>(this.url(path), body, options);
    }

    put<T>(path: string, body: unknown = {}, options: RequestOptions = {}): Observable<T> {
        return this.http.put<T>(this.url(path), body, options);
    }

    delete<T = void>(path: string, options: RequestOptions = {}): Observable<T> {
        return this.http.delete<T>(this.url(path), options);
    }

    isApiUrl(url: string): boolean {
        return url.startsWith(this.baseUrl) || url.includes(`${this.baseUrl}/`);
    }

    private url(path: string): string {
        return `${this.baseUrl}${path}`;
    }
}

export function toHttpParams(params: QueryParams): HttpParams {
    let httpParams = new HttpParams();
    for (const [key, value] of Object.entries(params)) {
        if (value === undefined || value === null || value === '') continue;
        httpParams = httpParams.set(key, Array.isArray(value) ? value.join(',') : String(value));
    }
    return httpParams;
}
