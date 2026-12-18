import { Directive, input } from '@angular/core';
import { onThumbError, thumbUrl } from './image';

/**
 * `<img [appThumb]="url">` : affiche la miniature 400 px d'une image téléversée
 * et retombe sur l'original si la miniature n'existe pas (voir `thumbUrl`).
 */
@Directive({
    selector: 'img[appThumb]',
    standalone: true,
    host: {
        '[src]': 'src()',
        'decoding': 'async',
        '(error)': 'onError($event)'
    }
})
export class ThumbDirective {
    readonly appThumb = input<string | null | undefined>();
    /** Image de repli si ni la miniature ni l'original ne se chargent. */
    readonly thumbFallback = input<string | undefined>();

    protected src(): string {
        return thumbUrl(this.appThumb());
    }

    protected onError(event: Event): void {
        onThumbError(event, this.thumbFallback());
    }
}
