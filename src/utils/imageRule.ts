export const MAX_IMAGE_BYTES = 300 * 1024; // 300KB hard limit
export const MAX_IMAGE_WIDTH = 1200;
export const JPEG_QUALITY = 0.8;

export const IMAGE_TOO_BIG_MESSAGE =
  'Image too big - must be less than 300KB. Please compress / take smaller photo.';

export const IMAGE_HELPER_TEXT = 'Max 300KB - JPG / WebP recommended';

export interface ImageCheckResult {
  ok: boolean;
  dataUrl?: string;
  sizeBytes?: number;
  error?: string;
}

function estimateDataUrlBytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return 0;
  const base64 = dataUrl.slice(commaIdx + 1);
  return Math.floor((base64.length * 3) / 4);
}

/**
 * Validates that a file is <= 300KB, then auto-compresses to max 1200px wide, JPG 80% quality.
 * Blocks any file > 300KB immediately with IMAGE_TOO_BIG_MESSAGE.
 */
export async function processImageUpload(file: File): Promise<ImageCheckResult> {
  if (!file.type.startsWith('image/')) {
    return { ok: false, error: 'Please choose an image file (JPG or WebP recommended).' };
  }

  if (file.size > MAX_IMAGE_BYTES) {
    return { ok: false, error: IMAGE_TOO_BIG_MESSAGE };
  }

  try {
    const objectUrl = URL.createObjectURL(file);
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not read image file.'));
      el.src = objectUrl;
    });
    URL.revokeObjectURL(objectUrl);

    const scale = img.width > MAX_IMAGE_WIDTH ? MAX_IMAGE_WIDTH / img.width : 1;
    const targetW = Math.max(1, Math.round(img.width * scale));
    const targetH = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return { ok: false, error: 'Canvas compression not supported on this device.' };
    }

    ctx.drawImage(img, 0, 0, targetW, targetH);
    const compressedUrl = canvas.toDataURL('image/jpeg', JPEG_QUALITY);
    const compressedBytes = estimateDataUrlBytes(compressedUrl);

    if (compressedBytes > MAX_IMAGE_BYTES) {
      return { ok: false, error: IMAGE_TOO_BIG_MESSAGE };
    }

    return { ok: true, dataUrl: compressedUrl, sizeBytes: compressedBytes };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to process image.',
    };
  }
}

/**
 * Checks an image URL (data URI or HTTP/HTTPS) against the 300KB limit before saving.
 * Gracefully skips if remote server blocks HEAD / Content-Length via CORS.
 */
export async function checkImageUrlSize(rawUrl: string): Promise<ImageCheckResult> {
  const url = rawUrl.trim();
  if (!url) return { ok: true };

  if (url.startsWith('data:')) {
    const bytes = estimateDataUrlBytes(url);
    if (bytes > MAX_IMAGE_BYTES) {
      return { ok: false, sizeBytes: bytes, error: IMAGE_TOO_BIG_MESSAGE };
    }
    return { ok: true, sizeBytes: bytes };
  }

  if (!/^https?:\/\//i.test(url)) {
    return { ok: true };
  }

  try {
    const res = await fetch(url, { method: 'HEAD' });
    if (!res.ok) return { ok: true };
    const lenHeader = res.headers.get('content-length');
    if (!lenHeader) return { ok: true };
    const bytes = parseInt(lenHeader, 10);
    if (Number.isFinite(bytes) && bytes > MAX_IMAGE_BYTES) {
      return { ok: false, sizeBytes: bytes, error: IMAGE_TOO_BIG_MESSAGE };
    }
    return { ok: true, sizeBytes: bytes };
  } catch {
    // CORS or network check unavailable — do not falsely block valid external URLs
    return { ok: true };
  }
}
