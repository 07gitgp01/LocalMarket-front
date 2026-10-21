import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { Subject, of } from 'rxjs';

import { ImageUploaderComponent } from './image-uploader.component';
import { MediaService, UploadEvent } from '@core/services/media.service';
import { MediaFile } from '@shared/models/media.model';

function file(name: string, type = 'image/png', size = 1024): File {
    const f = new File([new Uint8Array(Math.min(size, 16))], name, { type });
    Object.defineProperty(f, 'size', { value: size });
    return f;
}

function media(id: number, url: string): MediaFile {
    return { id, url, thumbUrl: `${url}?thumb`, width: 100, height: 100, size: 1000, purpose: 'product', createdAt: '' };
}

describe('ImageUploaderComponent', () => {
    let fixture: ComponentFixture<ImageUploaderComponent>;
    let component: ImageUploaderComponent;
    let mediaService: jasmine.SpyObj<MediaService>;
    let uploads: Subject<UploadEvent>[];
    let emitted: string[][];
    let uploading: boolean[];

    beforeEach(() => {
        uploads = [];
        mediaService = jasmine.createSpyObj<MediaService>('MediaService', ['uploadImage', 'deleteImage']);
        mediaService.uploadImage.and.callFake(() => {
            const subject = new Subject<UploadEvent>();
            uploads.push(subject);
            return subject.asObservable();
        });
        mediaService.deleteImage.and.returnValue(of(undefined));

        TestBed.configureTestingModule({
            imports: [ImageUploaderComponent],
            providers: [{ provide: MediaService, useValue: mediaService }]
        });
        fixture = TestBed.createComponent(ImageUploaderComponent);
        component = fixture.componentInstance;
        emitted = [];
        uploading = [];
        component.valueChange.subscribe(urls => emitted.push(urls));
        component.uploadingChange.subscribe(busy => uploading.push(busy));
    });

    function pick(...files: File[]): void {
        const input = fixture.nativeElement.querySelector('input[type=file]:not([capture])') as HTMLInputElement;
        const transfer = new DataTransfer();
        files.forEach(f => transfer.items.add(f));
        input.files = transfer.files;
        input.dispatchEvent(new Event('change'));
        fixture.detectChanges();
    }

    function notice(): string {
        return (fixture.nativeElement.querySelector('[role=alert]') as HTMLElement | null)?.textContent?.trim() ?? '';
    }

    describe('validation', () => {
        beforeEach(() => fixture.detectChanges());

        it('refuse un format non pris en charge', () => {
            pick(file('anim.gif', 'image/gif'));
            expect(mediaService.uploadImage).not.toHaveBeenCalled();
            expect(notice()).toContain('anim.gif : format non pris en charge');
        });

        it('refuse une image de plus de 8 Mo et un fichier vide', () => {
            pick(file('lourde.jpg', 'image/jpeg', 9 * 1024 * 1024), file('vide.png', 'image/png', 0));
            expect(mediaService.uploadImage).not.toHaveBeenCalled();
            expect(notice()).toContain('lourde.jpg : image trop lourde (9.0 Mo, 8 Mo maximum).');
            expect(notice()).toContain('vide.png : fichier vide.');
        });

        it('envoie seulement les fichiers valides d\'une sélection mixte', () => {
            pick(file('ok.webp', 'image/webp'), file('doc.pdf', 'application/pdf'));
            expect(mediaService.uploadImage).toHaveBeenCalledTimes(1);
            expect(mediaService.uploadImage.calls.mostRecent().args[0].name).toBe('ok.webp');
            expect(mediaService.uploadImage.calls.mostRecent().args[1]).toBe('product');
        });
    });

    it('respecte le maximum de photos et masque la zone de dépôt une fois plein', () => {
        fixture.componentRef.setInput('max', 2);
        fixture.componentRef.setInput('value', ['/media/a.webp']);
        fixture.detectChanges();

        pick(file('1.png'), file('2.png'), file('3.png'));
        expect(mediaService.uploadImage).toHaveBeenCalledTimes(1);
        expect(notice()).toContain('2 photo(s) ignorée(s) : 2 au maximum.');
        expect(component.isFull()).toBeTrue();
        expect(fixture.nativeElement.querySelector('.iu-drop')).toBeNull();
    });

    it('émet les URL à la fin de l\'envoi et signale l\'état d\'envoi', () => {
        fixture.componentRef.setInput('value', ['/media/existante.webp']);
        fixture.detectChanges();

        pick(file('photo.png'));
        expect(uploading).toEqual([true]);
        uploads[0].next({ type: 'progress', progress: 40 });
        fixture.detectChanges();
        expect((fixture.nativeElement.querySelector('progress') as HTMLProgressElement).value).toBe(40);
        expect(emitted).toEqual([]);

        uploads[0].next({ type: 'done', media: media(5, '/media/nouvelle.webp') });
        uploads[0].complete();
        fixture.detectChanges();
        expect(emitted).toEqual([['/media/existante.webp', '/media/nouvelle.webp']]);
        expect(uploading).toEqual([true, false]);
    });

    it('affiche l\'erreur d\'envoi (image invalide) sans émettre de valeur', () => {
        fixture.detectChanges();
        pick(file('cassée.png'));
        uploads[0].error(new HttpErrorResponse({ status: 422, error: { code: 'invalid_image', message: 'x' } }));
        fixture.detectChanges();
        expect(notice()).toContain('image invalide ou corrompue');
        expect(emitted).toEqual([]);
        expect(fixture.nativeElement.querySelector('[aria-label^="Réessayer"]')).not.toBeNull();
    });

    it('réordonne les photos (la première devient principale) et émet le nouvel ordre', () => {
        fixture.componentRef.setInput('value', ['/media/a.webp', '/media/b.webp', '/media/c.webp']);
        fixture.detectChanges();

        component.move(2, -1);
        expect(emitted.pop()).toEqual(['/media/a.webp', '/media/c.webp', '/media/b.webp']);
        component.move(1, -1);
        expect(emitted.pop()).toEqual(['/media/c.webp', '/media/a.webp', '/media/b.webp']);
        // Hors limites : sans effet.
        component.move(0, -1);
        expect(emitted).toEqual([]);

        fixture.detectChanges();
        const buttons = fixture.nativeElement.querySelectorAll('button[aria-label="Déplacer la photo 1 vers la gauche"]');
        expect((buttons[0] as HTMLButtonElement).disabled).toBeTrue();
        expect(fixture.nativeElement.querySelector('.iu-main')?.closest('li')?.querySelector('img')?.getAttribute('src'))
            .toBe('/media/c.webp');
    });

    it('retirer une photo téléversée dans la session la supprime du serveur', () => {
        fixture.detectChanges();
        pick(file('photo.png'));
        uploads[0].next({ type: 'done', media: media(9, '/media/p.webp') });
        fixture.detectChanges();
        emitted = [];

        component.remove(component.items()[0]);
        expect(mediaService.deleteImage).toHaveBeenCalledOnceWith(9);
        expect(emitted).toEqual([[]]);
    });

    it('retirer une image déjà enregistrée ne la supprime pas du serveur', () => {
        fixture.componentRef.setInput('value', ['/media/a.webp', '/media/b.webp']);
        fixture.detectChanges();
        component.remove(component.items()[0]);
        expect(mediaService.deleteImage).not.toHaveBeenCalled();
        expect(emitted).toEqual([['/media/b.webp']]);
    });

    it('après commit(), les nouvelles images ne sont plus supprimées au retrait', () => {
        fixture.detectChanges();
        pick(file('photo.png'));
        uploads[0].next({ type: 'done', media: media(3, '/media/p.webp') });
        component.commit();
        component.remove(component.items()[0]);
        expect(mediaService.deleteImage).not.toHaveBeenCalled();
    });
});
