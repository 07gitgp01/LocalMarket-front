import { onThumbError, originalFromThumb, thumbUrl } from './image';

describe('thumbUrl', () => {
    it('sert la miniature des images WebP téléversées', () => {
        expect(thumbUrl('/media/products/2026/ab12.webp')).toBe('/media/products/2026/ab12_thumb.webp');
        expect(thumbUrl('https://cdn.exemple.bf/media/x.webp?v=2')).toBe('https://cdn.exemple.bf/media/x_thumb.webp?v=2');
    });

    it("laisse intactes les autres images", () => {
        expect(thumbUrl('/media/x_thumb.webp')).toBe('/media/x_thumb.webp');
        expect(thumbUrl('https://images.exemple.com/photo.jpg')).toBe('https://images.exemple.com/photo.jpg');
        expect(thumbUrl('data:image/webp;base64,AAAA.webp')).toBe('data:image/webp;base64,AAAA.webp');
        expect(thumbUrl(null)).toBe('');
        expect(thumbUrl(undefined)).toBe('');
    });

    it("retrouve l'original d'une miniature", () => {
        expect(originalFromThumb('/media/x_thumb.webp?v=2')).toBe('/media/x.webp?v=2');
        expect(originalFromThumb('/media/x.png')).toBe('/media/x.png');
    });
});

describe('onThumbError', () => {
    function failOn(src: string, fallback?: string): HTMLImageElement {
        const img = document.createElement('img');
        img.setAttribute('src', src);
        onThumbError({ target: img } as unknown as Event, fallback);
        return img;
    }

    it("retombe sur l'original quand la miniature manque", () => {
        expect(failOn('/media/x_thumb.webp').getAttribute('src')).toBe('/media/x.webp');
    });

    it("puis sur l'image de repli, sans boucle", () => {
        expect(failOn('/media/x.webp', 'data:fallback').getAttribute('src')).toBe('data:fallback');
        expect(failOn('data:fallback', 'data:fallback').getAttribute('src')).toBe('data:fallback');
        expect(failOn('/media/x.webp').getAttribute('src')).toBe('/media/x.webp');
    });
});
