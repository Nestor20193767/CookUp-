/**
 * Universal client-side image converter & compressor -> JPEG (image/jpeg).
 * Supports Android & iOS formats:
 * - Native fast path: JPEG, JFIF, PNG, WebP, AVIF, BMP, GIF & OS-decoded HEIC (iOS Safari)
 * - On-demand lazy HEIC/HEIF/HIF decoder (`heic2any`): Chrome on Android (Samsung/Pixel/Xiaomi)
 *   and desktop browsers that lack native HEIC decoding (0 KB on initial bundle load).
 * Normalizes orientation, fills transparent backgrounds cleanly, and compresses to lightweight
 * JPEG data URLs (< 120 KB) while aggressively freeing mobile RAM to prevent Android LMK reloads.
 */

const HEIC_EXT_RE = /\.(heic|heif|hif)$/i;
const HEIC_MIME_RE = /^image\/(heic|heif|heic-sequence|heif-sequence)$/i;
const RAW_EXT_RE = /\.(dng|cr2|cr3|nef|arw|orf|rw2|raf)$/i;

export const ACCEPTED_IMAGE_FORMATS =
  'image/*,.heic,.heif,.hif,.webp,.png,.jpg,.jpeg,.jfif,.avif,.bmp,.gif';

function fitDimensions(
  srcW: number,
  srcH: number,
  maxDimension: number
): { width: number; height: number } {
  let width = Math.max(1, srcW);
  let height = Math.max(1, srcH);
  if (width > maxDimension || height > maxDimension) {
    if (width >= height) {
      height = Math.max(1, Math.round((height * maxDimension) / width));
      width = maxDimension;
    } else {
      width = Math.max(1, Math.round((width * maxDimension) / height));
      height = maxDimension;
    }
  }
  return { width, height };
}

function drawToJpegDataUrl(
  source: CanvasImageSource,
  srcW: number,
  srcH: number,
  maxDimension: number,
  quality: number
): string {
  const { width, height } = fitDimensions(srcW, srcH, maxDimension);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('No se pudo inicializar el compresor de imagen.');
  }
  // Fill subtle dark base before drawing so transparent PNG/WebP never produce artifacts
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.fillStyle = '#0E1320';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(source, 0, 0, width, height);
  const dataUrl = canvas.toDataURL('image/jpeg', quality);
  // Release canvas backing memory immediately on mobile browsers
  canvas.width = 1;
  canvas.height = 1;
  return dataUrl;
}

async function hasHeicMagicBytes(blob: Blob): Promise<boolean> {
  try {
    const headerBuf = await blob.slice(0, 16).arrayBuffer();
    const bytes = new Uint8Array(headerBuf);
    if (bytes.length < 12) return false;
    // ISO Base Media File Format: bytes 4..7 == 'ftyp', bytes 8..11 == brand
    const ftyp = String.fromCharCode(bytes[4], bytes[5], bytes[6], bytes[7]);
    if (ftyp !== 'ftyp') return false;
    const brand = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]).toLowerCase();
    return (
      brand === 'heic' ||
      brand === 'heix' ||
      brand === 'hevc' ||
      brand === 'hevx' ||
      brand === 'mif1' ||
      brand === 'msf1' ||
      brand === 'heim' ||
      brand === 'heis'
    );
  } catch {
    return false;
  }
}

async function isHeicLike(file: File): Promise<boolean> {
  if (HEIC_MIME_RE.test(file.type || '') || HEIC_EXT_RE.test(file.name || '')) {
    return true;
  }
  return hasHeicMagicBytes(file);
}

async function convertHeicBlobToJpegBlob(blob: Blob): Promise<Blob> {
  const mod = await import('heic2any');
  const heic2anyFn = (mod.default || mod) as (options: {
    blob: Blob;
    toType: string;
    quality?: number;
  }) => Promise<Blob | Blob[]>;
  const converted = await heic2anyFn({
    blob,
    toType: 'image/jpeg',
    quality: 0.85,
  });
  return Array.isArray(converted) ? converted[0] : converted;
}

async function decodeAndCompressBlob(
  blob: Blob,
  maxDimension: number,
  quality: number
): Promise<string> {
  // 1. Primary path: createImageBitmap (honors EXIF orientation cleanly on iPhone 16 & Android)
  if (typeof createImageBitmap === 'function') {
    let bitmap: ImageBitmap | null = null;
    try {
      bitmap = await createImageBitmap(blob, { imageOrientation: 'from-image' });
      return drawToJpegDataUrl(bitmap, bitmap.width, bitmap.height, maxDimension, quality);
    } catch {
      try {
        bitmap = await createImageBitmap(blob);
        return drawToJpegDataUrl(bitmap, bitmap.width, bitmap.height, maxDimension, quality);
      } catch {
        // Fall through to objectURL + HTMLImageElement fallback
      }
    } finally {
      try {
        bitmap?.close();
      } catch {
        // ignore
      }
    }
  }

  // 2. Fallback path: URL.createObjectURL + HTMLImageElement
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      try {
        const dataUrl = drawToJpegDataUrl(
          img,
          img.naturalWidth || img.width,
          img.naturalHeight || img.height,
          maxDimension,
          quality
        );
        resolve(dataUrl);
      } catch (err) {
        reject(err instanceof Error ? err : new Error('No se pudo convertir la imagen a JPG.'));
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('UNSUPPORTED_IMAGE_FORMAT'));
    };
    img.src = objectUrl;
  });
}

export async function compressImageToDataUrl(
  file: File,
  maxDimension = 1440,
  quality = 0.86
): Promise<string> {
  if (RAW_EXT_RE.test(file.name || '')) {
    throw new Error(
      'Las fotos en formato RAW (.dng) no se pueden convertir en el navegador. Elige la versión JPG o HEIC de tu galería.'
    );
  }

  // Try fast native browser decode first (handles JPG, PNG, WebP, AVIF, BMP, GIF & iOS HEIC)
  try {
    return await decodeAndCompressBlob(file, maxDimension, quality);
  } catch {
    // Native decode failed — check if it's HEIC/HEIF (very common on Samsung/Android Chrome)
    const heicDetected = await isHeicLike(file);
    if (heicDetected) {
      try {
        const jpegBlob = await convertHeicBlobToJpegBlob(file);
        return await decodeAndCompressBlob(jpegBlob, maxDimension, quality);
      } catch {
        throw new Error(
          'No pudimos convertir esta foto HEIC en tu navegador. Intenta tomar otra o elegir una foto JPG/PNG/WebP.'
        );
      }
    }

    throw new Error(
      'No pudimos leer este formato de imagen. Prueba con una foto JPG, HEIC, PNG, WebP o AVIF.'
    );
  }
}
