'use client';

/**
 * Downscales large phone camera photos (often 4-12 MB) into a crisp JPEG data URI
 * (max ~1280px, ~120-200 KB) for fast, reliable Gemini Vision extraction.
 * Falls back cleanly to standard FileReader data URI if canvas decoding fails.
 */
export function compressImageFileForAi(
  file: File,
  maxDimension = 1280,
  quality = 0.82
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected image file.'));
    reader.onload = () => {
      const originalDataUri = String(reader.result || '');
      if (typeof document === 'undefined' || !originalDataUri.startsWith('data:image/')) {
        resolve(originalDataUri);
        return;
      }

      const img = new window.Image();
      img.onerror = () => resolve(originalDataUri);
      img.onload = () => {
        try {
          let { width, height } = img;
          if (!width || !height) {
            resolve(originalDataUri);
            return;
          }

          if (width <= maxDimension && height <= maxDimension && file.size < 900_000) {
            resolve(originalDataUri);
            return;
          }

          if (width > height && width > maxDimension) {
            height = Math.round((height * maxDimension) / width);
            width = maxDimension;
          } else if (height > maxDimension) {
            width = Math.round((width * maxDimension) / height);
            height = maxDimension;
          }

          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(originalDataUri);
            return;
          }
          ctx.drawImage(img, 0, 0, width, height);
          const compressed = canvas.toDataURL('image/jpeg', quality);
          resolve(compressed || originalDataUri);
        } catch {
          resolve(originalDataUri);
        }
      };
      img.src = originalDataUri;
    };
    reader.readAsDataURL(file);
  });
}
