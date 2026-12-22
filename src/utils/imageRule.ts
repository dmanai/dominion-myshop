export const MAX_IMAGE_BYTES = 300 * 1024; // 300KB target
export const MAX_IMAGE_WIDTH = 800;

export const IMAGE_HELPER_TEXT = 'Auto-compressed to < 300KB (JPG, max 800px)';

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
 * Auto-compresses ANY uploaded image in-browser to max 800px wide, JPEG 0.7 -> 0.5 -> 0.35
 * (and reduces dimensions if still over 300KB) so sellers NEVER see "Image too big".
 */
export async function processImageUpload(file: File): Promise<ImageCheckResult> {
  if (!file.type.startsWith('image/')) {
    return { ok: false, error: 'Please choose an image file (JPG, PNG, or WebP).' };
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

    const qualities = [0.7, 0.5, 0.35, 0.25];
    let maxW = MAX_IMAGE_WIDTH;
    let finalUrl = '';
    let finalBytes = 0;

    for (let round = 0; round < 3; round++) {
      const scale = img.width > maxW ? maxW / img.width : 1;
      const targetW = Math.max(1, Math.round(img.width * scale));
      const targetH = Math.max(1, Math.round(img.height * scale));

      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        return { ok: false, error: 'Canvas compression not supported on this device.' };
      }

      // Fill white background before JPEG encode so transparent PNGs stay clean
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, targetW, targetH);
      ctx.drawImage(img, 0, 0, targetW, targetH);

      for (const q of qualities) {
        finalUrl = canvas.toDataURL('image/jpeg', q);
        finalBytes = estimateDataUrlBytes(finalUrl);
        if (finalBytes < MAX_IMAGE_BYTES) {
          return { ok: true, dataUrl: finalUrl, sizeBytes: finalBytes };
        }
      }
      maxW = Math.round(maxW * 0.7);
    }

    return { ok: true, dataUrl: finalUrl, sizeBytes: finalBytes };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to process image.',
    };
  }
}

/**
 * URL check kept non-blocking so sellers are never shown "Image too big".
 */
export async function checkImageUrlSize(rawUrl: string): Promise<ImageCheckResult> {
  const url = rawUrl.trim();
  if (!url) return { ok: true };
  return { ok: true };
}
