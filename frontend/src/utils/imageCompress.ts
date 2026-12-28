/**
 * Universal client-side image converter & compressor -> JPEG (image/jpeg).
 * Accepts PNG, WebP, AVIF, BMP, HEIC/HEIF (where supported by OS decoder) & camera captures,
 * normalizes orientation, fills transparent backgrounds cleanly, and compresses to lightweight
 * JPEG data URLs (< 120 KB) while aggressively freeing mobile RAM to prevent Android LMK reloads.
 */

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
  // Fill subtle dark/clean base before drawing so transparent PNG/WebP never produce artifacts
  ctx.fillStyle = '#0E1320';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(source, 0, 0, width, height);
  const dataUrl = canvas.toDataURL('image/jpeg', quality);
  // Release canvas backing memory immediately on mobile browsers
  canvas.width = 1;
  canvas.height = 1;
  return dataUrl;
}

export async function compressImageToDataUrl(
  file: File,
  maxDimension = 760,
  quality = 0.72
): Promise<string> {
  // 1. Primary path: createImageBitmap (lowest RAM footprint on Android/iOS, honors EXIF orientation,
  //    decodes WebP, PNG, AVIF, JPEG & OS-supported HEIC directly without base64-inflating the raw file)
  if (typeof createImageBitmap === 'function') {
    let bitmap: ImageBitmap | null = null;
    try {
      bitmap = await createImageBitmap(file);
      return drawToJpegDataUrl(bitmap, bitmap.width, bitmap.height, maxDimension, quality);
    } catch {
      // Fall through to objectURL + HTMLImageElement fallback
    } finally {
      try {
        bitmap?.close();
      } catch {
        // ignore
      }
    }
  }

  // 2. Fallback path: URL.createObjectURL + HTMLImageElement (much lower RAM than FileReader.readAsDataURL)
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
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
      reject(
        new Error(
          'No pudimos convertir este formato de imagen en tu navegador. Intenta seleccionar otra foto (JPG, PNG o WebP).'
        )
      );
    };
    img.src = objectUrl;
  });
}
