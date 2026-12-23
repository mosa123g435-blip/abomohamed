/**
 * Compresses an uploaded or camera-captured image on the client using Canvas.
 * Keeps images lightweight (~20–65 KB) for instant IndexedDB storage and rendering.
 */
export async function compressProductImage(
  file: File,
  maxDimension = 640,
  quality = 0.72
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('تعذّر قراءة ملف الصورة.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('ملف الصورة غير مدعوم.'));
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDimension || height > maxDimension) {
          if (width >= height) {
            height = Math.round((height * maxDimension) / width);
            width = maxDimension;
          } else {
            width = Math.round((width * maxDimension) / height);
            height = maxDimension;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, width);
        canvas.height = Math.max(1, height);
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('تعذّر ضغط الصورة في المتصفح.'));
          return;
        }
        // White background for transparent PNGs converted to JPEG/WebP
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

        // Prefer WebP when supported, fallback to JPEG
        const webpUrl = canvas.toDataURL('image/webp', quality);
        if (webpUrl.startsWith('data:image/webp')) {
          resolve(webpUrl);
        } else {
          resolve(canvas.toDataURL('image/jpeg', quality));
        }
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export function estimateDataUrlKb(dataUrl: string): number {
  if (!dataUrl) return 0;
  const base64Length = dataUrl.length - (dataUrl.indexOf(',') + 1);
  return Math.round(((base64Length * 3) / 4) / 1024);
}
