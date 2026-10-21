import {
    Component,
    DestroyRef,
    ElementRef,
    Injector,
    afterNextRender,
    booleanAttribute,
    computed,
    effect,
    inject,
    input,
    numberAttribute,
    output,
    signal,
    untracked
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatIconModule } from '@angular/material/icon';
import { Subscription } from 'rxjs';

import { MediaService } from '@core/services/media.service';
import { apiErrorCode, apiErrorMessage } from '@core/interceptors/http.interceptor';
import { MEDIA_ACCEPTED_TYPES, MEDIA_MAX_BYTES, MediaPurpose } from '@shared/models/media.model';

type ItemStatus = 'done' | 'uploading' | 'error';

interface UploadItem {
    key: string;
    /** URL définitive (présente dès que status = done). */
    url: string | null;
    /** Aperçu : miniature serveur, URL existante ou blob local pendant l'envoi. */
    preview: string;
    name: string;
    status: ItemStatus;
    progress: number;
    error: string | null;
    /** Image téléversée pendant cette session et pas encore enregistrée : supprimable côté serveur. */
    mediaId: number | null;
    file: File | null;
}

const ACCEPT = MEDIA_ACCEPTED_TYPES.join(',');
const URL_PATTERN = /^(https?:\/\/|\/)\S+$/i;
let nextId = 0;

/**
 * Téléversement d'images : glisser-déposer, sélection, photo (mobile), progression,
 * aperçu, suppression et réordonnancement (la première image est la principale).
 *
 * Contrat : `value` = URLs enregistrées, `valueChange` émis à chaque changement
 * (envoi terminé, retrait, déplacement). Les URLs externes existantes sont conservées.
 */
@Component({
    selector: 'app-image-uploader',
    standalone: true,
    imports: [MatIconModule],
    template: `
    <div class="iu" role="group" [attr.aria-labelledby]="uid + '-label'" [attr.aria-describedby]="uid + '-hint'">
      <div class="iu-head">
        <span class="iu-label" [id]="uid + '-label'">{{ label() }}</span>
        @if (max() > 1) { <span class="badge">{{ items().length }}/{{ max() }}</span> }
      </div>

      @if (!isFull()) {
        <div class="iu-drop" [class.is-over]="dragOver()"
             (dragenter)="onDragOver($event)" (dragover)="onDragOver($event)"
             (dragleave)="dragOver.set(false)" (drop)="onDrop($event)">
          <mat-icon aria-hidden="true">add_photo_alternate</mat-icon>
          <p class="iu-drop-txt">Glissez-déposez vos photos ici ou</p>
          <div class="iu-drop-actions">
            <button type="button" class="btn btn-secondary" (click)="fileInput.click()">
              <mat-icon aria-hidden="true">photo_library</mat-icon>
              {{ max() > 1 && multiple() ? 'Choisir des photos' : 'Choisir une photo' }}
            </button>
            @if (capture(); as mode) {
              <button type="button" class="btn btn-outline iu-camera" (click)="cameraInput.click()">
                <mat-icon aria-hidden="true">photo_camera</mat-icon> Prendre une photo
              </button>
              <input #cameraInput type="file" class="sr-only" tabindex="-1" aria-hidden="true" [accept]="accept"
                     [attr.capture]="mode" (change)="onPick(cameraInput)">
            }
          </div>
          <input #fileInput type="file" class="sr-only" tabindex="-1" aria-hidden="true" [accept]="accept"
                 [multiple]="multiple() && max() > 1" (change)="onPick(fileInput)">
        </div>
      }
      <p class="iu-hint" [id]="uid + '-hint'">
        JPEG, PNG ou WebP, 8 Mo maximum{{ max() > 1 ? ', ' + max() + ' photos au plus. La première est la photo principale.' : '.' }}
        {{ hint() }}
      </p>

      @if (allowUrl() && !isFull()) {
        @if (!urlOpen()) {
          <button type="button" class="iu-link" (click)="openUrl()">
            <mat-icon aria-hidden="true">link</mat-icon> Ajouter par URL
          </button>
        } @else {
          <div class="iu-url">
            <label class="sr-only" [for]="uid + '-url'">Adresse de l'image</label>
            <input [id]="uid + '-url'" class="iu-url-input" type="url" inputmode="url" placeholder="https://…"
                   [value]="urlDraft()" (input)="urlDraft.set(urlField.value)" #urlField
                   (keydown.enter)="$event.preventDefault(); addUrl()" (keydown.escape)="urlOpen.set(false)"
                   [attr.aria-invalid]="!!urlError()" [attr.aria-describedby]="urlError() ? uid + '-url-err' : null">
            <button type="button" class="btn btn-outline" (click)="addUrl()">Ajouter</button>
            <button type="button" class="btn btn-ghost btn-icon" (click)="urlOpen.set(false)" aria-label="Annuler l'ajout par URL">
              <mat-icon aria-hidden="true">close</mat-icon>
            </button>
          </div>
          @if (urlError()) { <p class="iu-err" [id]="uid + '-url-err'">{{ urlError() }}</p> }
        }
      }

      <p class="sr-only" aria-live="polite">{{ announcement() }}</p>
      @if (notice()) { <p class="iu-err" role="alert">{{ notice() }}</p> }

      @if (items().length > 0) {
        <ul class="iu-list" [class.is-single]="max() === 1">
          @for (item of items(); track item.key; let i = $index; let first = $first; let last = $last) {
            <li class="iu-item" [attr.data-status]="item.status">
              <div class="iu-thumb">
                <img [src]="item.preview" [alt]="altFor(i)" loading="lazy">
                @if (first && max() > 1 && item.status === 'done') { <span class="badge badge-primary iu-main">Principale</span> }
                @if (item.status === 'uploading') {
                  <div class="iu-progress">
                    <progress max="100" [value]="item.progress" [attr.aria-label]="'Envoi de ' + item.name"></progress>
                    <span aria-hidden="true">{{ item.progress }} %</span>
                  </div>
                }
              </div>
              @if (item.status === 'error') {
                <p class="iu-err iu-item-err" role="alert"><strong>{{ item.name }}</strong> : {{ item.error }}</p>
              }
              <div class="iu-actions">
                @if (max() > 1 && items().length > 1) {
                  <button type="button" class="btn btn-outline btn-icon" [id]="uid + '-' + item.key + '-prev'"
                          [disabled]="first" (click)="move(i, -1)" [attr.aria-label]="'Déplacer la photo ' + (i + 1) + ' vers la gauche'">
                    <mat-icon aria-hidden="true">arrow_back</mat-icon>
                  </button>
                  <button type="button" class="btn btn-outline btn-icon" [id]="uid + '-' + item.key + '-next'"
                          [disabled]="last" (click)="move(i, 1)" [attr.aria-label]="'Déplacer la photo ' + (i + 1) + ' vers la droite'">
                    <mat-icon aria-hidden="true">arrow_forward</mat-icon>
                  </button>
                }
                @if (item.status === 'error' && item.file) {
                  <button type="button" class="btn btn-outline btn-icon" (click)="retry(item)" [attr.aria-label]="'Réessayer l\\'envoi de ' + item.name">
                    <mat-icon aria-hidden="true">refresh</mat-icon>
                  </button>
                }
                <button type="button" class="btn btn-outline btn-icon iu-remove" (click)="remove(item)"
                        [attr.aria-label]="(item.status === 'uploading' ? 'Annuler l\\'envoi de la photo ' : 'Retirer la photo ') + (i + 1)">
                  <mat-icon aria-hidden="true">{{ item.status === 'uploading' ? 'close' : 'delete_outline' }}</mat-icon>
                </button>
              </div>
            </li>
          }
        </ul>
      }
    </div>
  `,
    styles: [`
    :host { display: block; }
    .iu { display: grid; gap: var(--space-3); }
    .iu-head { display: flex; align-items: center; gap: var(--space-2); }
    .iu-label { font-weight: 600; color: var(--text); }
    .iu-drop {
      display: grid; justify-items: center; gap: var(--space-2); padding: var(--space-5) var(--space-4);
      border: 2px dashed var(--border-strong); border-radius: var(--radius-lg);
      background: var(--surface-muted); color: var(--text-secondary); text-align: center;
      transition: border-color var(--dur) var(--ease), background-color var(--dur) var(--ease);
    }
    .iu-drop > .mat-icon { font-size: 32px; width: 32px; height: 32px; color: var(--primary); }
    .iu-drop.is-over { border-color: var(--primary); background: var(--primary-tint); }
    .iu-drop-txt { margin: 0; font-size: var(--text-sm); }
    .iu-drop-actions { display: flex; flex-wrap: wrap; justify-content: center; gap: var(--space-2); }
    .iu-camera { display: none; }
    @media (pointer: coarse) { .iu-camera { display: inline-flex; } }
    .iu-hint { margin: 0; font-size: var(--text-sm); color: var(--text-muted); }
    .iu-link {
      justify-self: start; display: inline-flex; align-items: center; gap: var(--space-1);
      min-height: var(--tap-target); padding: 0; border: 0; background: none; cursor: pointer;
      color: var(--primary); font-size: var(--text-sm); font-weight: 600;
    }
    .iu-link:hover { text-decoration: underline; text-underline-offset: 3px; }
    .iu-link .mat-icon { font-size: 18px; width: 18px; height: 18px; }
    .iu-url { display: flex; flex-wrap: wrap; gap: var(--space-2); }
    .iu-url-input {
      flex: 1 1 220px; min-height: var(--tap-target); padding: 0 var(--space-3);
      border: 1px solid var(--border-strong); border-radius: var(--radius-md);
      background: var(--surface); color: var(--text); font-size: var(--text-base);
    }
    .iu-url-input[aria-invalid='true'] { border-color: var(--danger); }
    .iu-err { margin: 0; color: var(--danger); font-size: var(--text-sm); }
    .iu-list {
      display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: var(--space-3);
      margin: 0; padding: 0; list-style: none;
    }
    .iu-list.is-single { grid-template-columns: minmax(0, 280px); }
    .iu-item {
      display: grid; gap: var(--space-2); padding: var(--space-2);
      border: 1px solid var(--border); border-radius: var(--radius-md); background: var(--surface);
    }
    .iu-item[data-status='error'] { border-color: var(--danger); background: var(--danger-soft); }
    .iu-thumb { position: relative; overflow: hidden; aspect-ratio: 1; border-radius: var(--radius-sm); background: var(--surface-muted); }
    .iu-thumb img { width: 100%; height: 100%; object-fit: cover; }
    .iu-item[data-status='uploading'] img, .iu-item[data-status='error'] img { opacity: 0.55; }
    .iu-main { position: absolute; top: var(--space-2); left: var(--space-2); }
    .iu-progress {
      position: absolute; inset: auto 0 0; display: grid; gap: 2px; padding: var(--space-2);
      background: var(--surface); font-size: var(--text-xs); font-weight: 600; color: var(--text);
    }
    .iu-progress progress { width: 100%; height: 6px; accent-color: var(--primary); }
    .iu-item-err { font-size: var(--text-xs); }
    .iu-actions { display: flex; flex-wrap: wrap; gap: var(--space-1); }
    .iu-remove { margin-left: auto; }
    .iu-remove:hover:not(:disabled) { border-color: var(--danger); color: var(--danger); }
  `]
})
export class ImageUploaderComponent {
    private readonly media = inject(MediaService);
    private readonly destroyRef = inject(DestroyRef);
    private readonly injector = inject(Injector);
    private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

    /** URLs des images enregistrées (ordre = ordre d'affichage). */
    readonly value = input<string[] | null>([]);
    readonly purpose = input<MediaPurpose>('product');
    readonly max = input(10, { transform: numberAttribute });
    readonly multiple = input(true, { transform: booleanAttribute });
    readonly label = input('Photos');
    /** Texte d'aide complémentaire (format conseillé…). */
    readonly hint = input('');
    /** Ajoute un bouton « Prendre une photo » sur mobile (`capture` du champ fichier). */
    readonly capture = input<'environment' | 'user' | null>(null);
    /** Lien secondaire « Ajouter par URL ». */
    readonly allowUrl = input(true, { transform: booleanAttribute });

    readonly valueChange = output<string[]>();
    /** `true` tant qu'un envoi est en cours (pour bloquer l'enregistrement du formulaire). */
    readonly uploadingChange = output<boolean>();

    readonly uid = `iu-${++nextId}`;
    readonly accept = ACCEPT;
    readonly items = signal<UploadItem[]>([]);
    readonly dragOver = signal(false);
    readonly notice = signal<string | null>(null);
    readonly announcement = signal('');
    readonly urlOpen = signal(false);
    readonly urlDraft = signal('');
    readonly urlError = signal<string | null>(null);

    readonly isFull = computed(() => this.items().length >= this.max());
    private readonly uploading = computed(() => this.items().some(item => item.status === 'uploading'));
    private readonly uploads = new Map<string, Subscription>();

    constructor() {
        // Synchronise l'état interne avec la valeur du parent (comparaison par contenu).
        effect(() => {
            const urls = (this.value() ?? []).filter(Boolean);
            untracked(() => this.syncFromValue(urls));
        });
        let wasUploading = false;
        effect(() => {
            const busy = this.uploading();
            if (busy !== wasUploading) {
                wasUploading = busy;
                untracked(() => this.uploadingChange.emit(busy));
            }
        });
        this.destroyRef.onDestroy(() => {
            this.uploads.forEach(sub => sub.unsubscribe());
            this.items().forEach(item => revokePreview(item.preview));
        });
    }

    /**
     * À appeler après l'enregistrement du formulaire parent : les images actuelles
     * sont désormais référencées et ne doivent plus être supprimées du serveur au retrait.
     */
    commit(): void {
        this.items.update(list => list.map(item => (item.mediaId ? { ...item, mediaId: null } : item)));
    }

    altFor(index: number): string {
        return this.max() > 1 ? `${this.label()} : photo ${index + 1}` : this.label();
    }

    // ── Sélection ────────────────────────────────────────────────────────────
    onDragOver(event: DragEvent): void {
        if (!event.dataTransfer?.types.includes('Files')) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = 'copy';
        this.dragOver.set(true);
    }

    onDrop(event: DragEvent): void {
        event.preventDefault();
        this.dragOver.set(false);
        this.addFiles(Array.from(event.dataTransfer?.files ?? []));
    }

    onPick(field: HTMLInputElement): void {
        this.addFiles(Array.from(field.files ?? []));
        field.value = '';
    }

    private addFiles(files: File[]): void {
        if (files.length === 0) return;
        const problems: string[] = [];
        const slots = this.max() - this.items().length;
        let accepted = files;
        if (!this.multiple() || this.max() === 1) accepted = accepted.slice(0, 1);
        if (accepted.length > slots) {
            problems.push(`${accepted.length - slots} photo(s) ignorée(s) : ${this.max()} au maximum.`);
            accepted = accepted.slice(0, Math.max(0, slots));
        }
        const valid: File[] = [];
        for (const file of accepted) {
            const error = validateFile(file);
            if (error) problems.push(`${file.name} : ${error}`);
            else valid.push(file);
        }
        this.notice.set(problems.length ? problems.join(' ') : null);
        if (valid.length === 0) return;

        const added: UploadItem[] = valid.map(file => ({
            key: `f${++nextId}`,
            url: null,
            preview: URL.createObjectURL(file),
            name: file.name,
            status: 'uploading',
            progress: 0,
            error: null,
            mediaId: null,
            file
        }));
        this.items.update(list => [...list, ...added]);
        this.announcement.set(valid.length > 1 ? `Envoi de ${valid.length} photos…` : `Envoi de ${valid[0].name}…`);
        added.forEach(item => this.upload(item));
    }

    retry(item: UploadItem): void {
        if (!item.file) return;
        this.patch(item.key, { status: 'uploading', progress: 0, error: null });
        this.upload({ ...item, status: 'uploading' });
    }

    private upload(item: UploadItem): void {
        if (!item.file) return;
        this.uploads.get(item.key)?.unsubscribe();
        const sub = this.media
            .uploadImage(item.file, this.purpose())
            .pipe(takeUntilDestroyed(this.destroyRef))
            .subscribe({
                next: event => {
                    if (event.type === 'progress') {
                        this.patch(item.key, { progress: event.progress });
                        return;
                    }
                    const current = this.items().find(entry => entry.key === item.key);
                    if (current) revokePreview(current.preview);
                    this.patch(item.key, {
                        status: 'done',
                        progress: 100,
                        url: event.media.url,
                        preview: event.media.thumbUrl || event.media.url,
                        mediaId: event.media.id,
                        file: null
                    });
                    this.uploads.delete(item.key);
                    this.announcement.set(`${item.name} envoyée.`);
                    this.emit();
                },
                error: (err: unknown) => {
                    this.uploads.delete(item.key);
                    this.patch(item.key, { status: 'error', error: uploadErrorMessage(err) });
                    this.announcement.set(`Échec de l'envoi de ${item.name}.`);
                }
            });
        this.uploads.set(item.key, sub);
    }

    // ── Ajout par URL ────────────────────────────────────────────────────────
    openUrl(): void {
        this.urlOpen.set(true);
        this.urlError.set(null);
        afterNextRender(() => this.focusById(`${this.uid}-url`), { injector: this.injector });
    }

    addUrl(): void {
        const url = this.urlDraft().trim();
        if (!URL_PATTERN.test(url)) {
            this.urlError.set('Adresse invalide (https://…)');
            return;
        }
        if (this.items().some(item => item.url === url)) {
            this.urlError.set('Cette image est déjà dans la liste');
            return;
        }
        if (this.isFull()) return;
        this.items.update(list => [...list, existingItem(url)]);
        this.urlDraft.set('');
        this.urlError.set(null);
        this.urlOpen.set(false);
        this.announcement.set('Image ajoutée.');
        this.emit();
    }

    // ── Liste ────────────────────────────────────────────────────────────────
    remove(item: UploadItem): void {
        this.uploads.get(item.key)?.unsubscribe();
        this.uploads.delete(item.key);
        revokePreview(item.preview);
        if (item.mediaId !== null) {
            // Image téléversée dans cette session et jamais enregistrée : on libère le stockage.
            this.media.deleteImage(item.mediaId).subscribe({ error: () => undefined });
        }
        this.items.update(list => list.filter(entry => entry.key !== item.key));
        this.notice.set(null);
        this.announcement.set(item.status === 'uploading' ? 'Envoi annulé.' : 'Photo retirée.');
        if (item.status === 'done') this.emit();
    }

    move(index: number, delta: -1 | 1): void {
        const target = index + delta;
        const list = [...this.items()];
        if (target < 0 || target >= list.length) return;
        const [moved] = list.splice(index, 1);
        list.splice(target, 0, moved);
        this.items.set(list);
        this.announcement.set(
            `Photo déplacée en position ${target + 1} sur ${list.length}${target === 0 ? ', photo principale' : ''}.`
        );
        this.emit();
        // Le bouton peut devenir inactif en bout de liste : on garde le focus sur la photo déplacée.
        const atEdge = target === 0 || target === list.length - 1;
        const direction = atEdge ? (delta < 0 ? 'next' : 'prev') : delta < 0 ? 'prev' : 'next';
        afterNextRender(() => this.focusById(`${this.uid}-${moved.key}-${direction}`), { injector: this.injector });
    }

    // ── Interne ──────────────────────────────────────────────────────────────
    private emit(): void {
        this.valueChange.emit(this.doneUrls());
    }

    private doneUrls(): string[] {
        return this.items().flatMap(item => (item.status === 'done' && item.url ? [item.url] : []));
    }

    private syncFromValue(urls: string[]): void {
        if (sameList(urls, this.doneUrls())) return;
        const byUrl = new Map(this.items().filter(item => item.url).map(item => [item.url as string, item]));
        const done = urls.map(url => byUrl.get(url) ?? existingItem(url));
        const pending = this.items().filter(item => item.status !== 'done');
        this.items().forEach(item => {
            if (item.status === 'done' && !urls.includes(item.url ?? '')) revokePreview(item.preview);
        });
        this.items.set([...done, ...pending]);
    }

    private patch(key: string, changes: Partial<UploadItem>): void {
        this.items.update(list => list.map(item => (item.key === key ? { ...item, ...changes } : item)));
    }

    private focusById(id: string): void {
        this.host.nativeElement.querySelector<HTMLElement>(`#${CSS.escape(id)}`)?.focus();
    }
}

function existingItem(url: string): UploadItem {
    return {
        key: `u${++nextId}`,
        url,
        preview: url,
        name: url.split('/').pop() || 'image',
        status: 'done',
        progress: 100,
        error: null,
        mediaId: null,
        file: null
    };
}

function validateFile(file: File): string | null {
    if (!(MEDIA_ACCEPTED_TYPES as readonly string[]).includes(file.type)) return 'format non pris en charge (JPEG, PNG ou WebP).';
    if (file.size > MEDIA_MAX_BYTES) return `image trop lourde (${(file.size / 1024 / 1024).toFixed(1)} Mo, 8 Mo maximum).`;
    if (file.size === 0) return 'fichier vide.';
    return null;
}

function uploadErrorMessage(err: unknown): string {
    switch (apiErrorCode(err)) {
        case 'invalid_image':
            return 'image invalide ou corrompue (JPEG, PNG ou WebP uniquement).';
        case 'file_too_large':
            return 'image trop lourde (8 Mo maximum).';
        default:
            return apiErrorMessage(err);
    }
}

function revokePreview(url: string): void {
    if (url.startsWith('blob:')) URL.revokeObjectURL(url);
}

function sameList(a: readonly string[], b: readonly string[]): boolean {
    return a.length === b.length && a.every((value, index) => value === b[index]);
}
