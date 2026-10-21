import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpContext, HttpEvent, HttpEventType } from '@angular/common/http';
import { Observable, filter, map } from 'rxjs';
import { ApiService } from './api.service';
import { SKIP_ERROR_TOAST } from '../interceptors/http-context';
import { MediaFile, MediaPurpose } from '@shared/models/media.model';

/** Étape d'un téléversement : progression (0–100) puis image enregistrée. */
export type UploadEvent =
    | { type: 'progress'; progress: number }
    | { type: 'done'; media: MediaFile };

/**
 * Téléversement d'images (`/media/images`). Les erreurs ne déclenchent pas de toast :
 * l'appelant les affiche au plus près du fichier concerné (invalid_image, file_too_large…).
 */
@Injectable({ providedIn: 'root' })
export class MediaService {
    private readonly http = inject(HttpClient);
    private readonly api = inject(ApiService);

    uploadImage(file: File, purpose: MediaPurpose): Observable<UploadEvent> {
        const body = new FormData();
        body.append('file', file, file.name);
        body.append('purpose', purpose);
        return this.http
            .post<MediaFile>(`${this.api.baseUrl}/media/images`, body, {
                reportProgress: true,
                observe: 'events',
                context: silent()
            })
            .pipe(
                map((event: HttpEvent<MediaFile>): UploadEvent | null => {
                    if (event.type === HttpEventType.UploadProgress) {
                        const total = event.total ?? file.size;
                        // 99 % max tant que le serveur n'a pas fini l'optimisation.
                        return { type: 'progress', progress: total ? Math.min(99, Math.round((event.loaded / total) * 100)) : 0 };
                    }
                    if (event.type === HttpEventType.Response && event.body) {
                        return { type: 'done', media: event.body };
                    }
                    return null;
                }),
                filter((event): event is UploadEvent => event !== null)
            );
    }

    deleteImage(id: number): Observable<void> {
        return this.api.delete<void>(`/media/${id}`, { context: silent() });
    }
}

function silent(): HttpContext {
    return new HttpContext().set(SKIP_ERROR_TOAST, true);
}
