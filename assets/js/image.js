// Redimensiona y comprime imágenes en el navegador antes de subirlas.
// Máx. 1200 px en el lado largo, WebP (JPEG si el navegador no codifica WebP).

async function decode(file) {
  if ('createImageBitmap' in window) {
    try {
      return await createImageBitmap(file, { imageOrientation: 'from-image' });
    } catch { /* Safari antiguo: caemos a <img> */ }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    await img.decode();
    return img;
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

const toBlob = (canvas, type, quality) =>
  new Promise((resolve) => canvas.toBlob(resolve, type, quality));

export async function compressImage(file, { maxSize = 1200, quality = 0.82 } = {}) {
  let source;
  try {
    source = await decode(file);
  } catch {
    throw new Error('No se pudo leer la imagen. Prueba con un JPG, PNG o WebP (HEIC no siempre funciona en ordenador).');
  }
  const srcW = source.width || source.naturalWidth;
  const srcH = source.height || source.naturalHeight;
  const scale = Math.min(1, maxSize / Math.max(srcW, srcH));
  const w = Math.max(1, Math.round(srcW * scale));
  const hgt = Math.max(1, Math.round(srcH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = hgt;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, w, hgt);

  let blob = await toBlob(canvas, 'image/webp', quality);
  if (!blob || blob.type !== 'image/webp') {
    // Sin soporte WebP: JPEG con fondo blanco (por si había transparencia).
    ctx.globalCompositeOperation = 'destination-over';
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, hgt);
    blob = await toBlob(canvas, 'image/jpeg', 0.85);
  }
  source.close?.();
  if (!blob) throw new Error('No se pudo comprimir la imagen.');
  return {
    blob,
    width: w,
    height: hgt,
    contentType: blob.type,
    ext: blob.type === 'image/webp' ? 'webp' : 'jpg',
  };
}
