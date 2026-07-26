interface CropPixels {
  x: number;
  y: number;
  width: number;
  height: number;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

// Maximum output dimension for avatars — keeps uploads fast and storage
// costs low while still being crisp on Retina displays (400px at 2x = 200dp).
const MAX_AVATAR_SIZE = 400;

// Draws only the cropped region onto a reasonably-sized canvas and exports
// it as a compressed JPEG blob. The output never exceeds MAX_AVATAR_SIZE on
// its longest side, which dramatically speeds up Firebase Storage uploads
// compared to shipping the original multi-megapixel crop.
export async function getCroppedImageBlob(imageSrc: string, crop: CropPixels): Promise<Blob> {
  const image = await loadImage(imageSrc);
  const canvas = document.createElement('canvas');

  // Scale down the crop if it's larger than MAX_AVATAR_SIZE
  const longestSide = Math.max(crop.width, crop.height);
  let outputWidth = crop.width;
  let outputHeight = crop.height;

  if (longestSide > MAX_AVATAR_SIZE) {
    const scale = MAX_AVATAR_SIZE / longestSide;
    outputWidth = Math.round(crop.width * scale);
    outputHeight = Math.round(crop.height * scale);
  }

  canvas.width = outputWidth;
  canvas.height = outputHeight;

  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas is not supported in this browser');

  // Use image-rendering for smooth downscaling
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  ctx.drawImage(image, crop.x, crop.y, crop.width, crop.height, 0, 0, outputWidth, outputHeight);

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Failed to encode the cropped image'));
      },
      'image/jpeg',
      0.85, // Balanced quality — visually lossless at this resolution
    );
  });
}
