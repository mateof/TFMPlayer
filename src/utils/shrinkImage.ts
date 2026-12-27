/**
 * A smaller JPEG of an image, its short side being `side` pixels. The same
 * image when it is not bigger than that or cannot be read.
 */
export async function shrinkImage(dataUrl: string, side: number, quality = 0.82): Promise<string> {
  try {
    const bitmap = await createImageBitmap(await (await fetch(dataUrl)).blob());
    const scale = side / Math.min(bitmap.width, bitmap.height);
    if (scale >= 1) {
      bitmap.close();
      return dataUrl;
    }
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const context = canvas.getContext('2d');
    if (!context) return dataUrl;
    context.imageSmoothingQuality = 'high';
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    return canvas.toDataURL('image/jpeg', quality);
  } catch {
    return dataUrl;
  }
}
