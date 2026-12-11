import { MAX_IMAGE_BYTES, MAX_IMAGE_SIDE } from './creative';

/** Width and height that fit inside a max side, keeping the shape. Never upscales. */
export function fitWithin(width: number, height: number, maxSide = MAX_IMAGE_SIDE): { width: number; height: number } {
  if (width <= 0 || height <= 0) return { width: 0, height: 0 };
  const scale = Math.min(1, maxSide / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** Bytes in a base64 data URL. */
export function dataUrlBytes(dataUrl: string): number {
  const b64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
  return Math.floor((b64.length * 3) / 4) - (b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0);
}

/**
 * Shrinks a picture in the browser to a JPEG of at most MAX_IMAGE_BYTES, so the upload is
 * small and the original file never leaves the phone. Browser only.
 */
export async function shrinkImage(file: File): Promise<string> {
  if (!/^image\/(jpeg|png|webp|gif|heic|heif)$/i.test(file.type) && !/^image\//.test(file.type)) {
    throw new Error('not-image');
  }
  const bitmapUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('unreadable'));
      el.src = bitmapUrl;
    });
    let side = MAX_IMAGE_SIDE;
    for (let attempt = 0; attempt < 6; attempt++) {
      const { width, height } = fitWithin(img.naturalWidth, img.naturalHeight, side);
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('no-canvas');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);
      for (const quality of [0.82, 0.7, 0.58]) {
        const url = canvas.toDataURL('image/jpeg', quality);
        if (dataUrlBytes(url) <= MAX_IMAGE_BYTES) return url;
      }
      side = Math.round(side * 0.75);
    }
    throw new Error('too-big');
  } finally {
    URL.revokeObjectURL(bitmapUrl);
  }
}
