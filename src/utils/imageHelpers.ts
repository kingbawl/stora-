/**
 * Compresses an uploaded image file to a lightweight data URL suitable for
 * local persistence until Supabase Storage is connected.
 */
export async function readAndCompressImage(
  file: File,
  maxDimension: number = 900,
  quality: number = 0.82
): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please select a valid image file (PNG, JPG, or WebP).');
  }
  if (file.size > 8 * 1024 * 1024) {
    throw new Error('Image must be smaller than 8 MB.');
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected image.'));
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const img = new Image();
      img.onerror = () => reject(new Error('Could not process the selected image.'));
      img.onload = () => {
        const scale = Math.min(1, maxDimension / Math.max(img.width, img.height));
        const targetWidth = Math.max(1, Math.round(img.width * scale));
        const targetHeight = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = targetWidth;
        canvas.height = targetHeight;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(result);
          return;
        }
        ctx.drawImage(img, 0, 0, targetWidth, targetHeight);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = result;
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Reads a short video file into a data URL for local preview/persistence.
 * Files over 5 MB should be hosted externally (e.g., Supabase Storage / CDN) and pasted as a URL.
 */
export async function readVideoFileAsDataUrl(
  file: File,
  maxBytes: number = 5 * 1024 * 1024
): Promise<string> {
  if (!file.type.startsWith('video/')) {
    throw new Error('Please select a valid video file (MP4, WebM, or MOV).');
  }
  const allowedMimes = new Set(['video/mp4', 'video/webm', 'video/ogg', 'video/quicktime']);
  if (!allowedMimes.has(file.type.toLowerCase())) {
    throw new Error('Supported video formats: MP4, WebM, OGG, or MOV.');
  }
  if (file.size > maxBytes) {
    throw new Error(
      'Video file is over 5 MB. Compress it or paste a hosted video URL (MP4/WebM) instead.'
    );
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected video.'));
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      if (!result.startsWith('data:video/')) {
        reject(new Error('Invalid video data.'));
        return;
      }
      resolve(result);
    };
    reader.readAsDataURL(file);
  });
}

