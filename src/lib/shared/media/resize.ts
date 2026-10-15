/**
 * Makes a smaller copy of an image in the browser (thumbnail or display size). Redrawing on a
 * canvas also drops EXIF data such as the location, which must not reach presentation copies.
 * Returns null when the browser cannot do it: the original is then used as a fallback.
 */
export const makeDerivative = async (file: File, maxSide: number): Promise<Blob | null> => {
  try {
    const bitmap = await createImageBitmap(file); // respects the EXIF orientation
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) return null;

    context.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();

    return await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/webp", 0.82));
  } catch {
    return null;
  }
};
