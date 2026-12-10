import { supabase } from './supabase';

const BUCKET_NAME = 'menu-assets';
const MAX_WIDTH_PX = 800;
const WEBP_QUALITY = 0.8;

function loadImageFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('No se pudo leer la imagen seleccionada.'));
    };
    img.src = url;
  });
}

export async function compressImageToWebP(
  file: File,
  maxWidth = MAX_WIDTH_PX,
  quality = WEBP_QUALITY
): Promise<Blob> {
  const img = await loadImageFromFile(file);
  const scale = img.naturalWidth > maxWidth ? maxWidth / img.naturalWidth : 1;
  const targetWidth = Math.max(1, Math.round(img.naturalWidth * scale));
  const targetHeight = Math.max(1, Math.round(img.naturalHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Tu navegador no soporta compresión de imágenes.');
  }

  ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('No fue posible comprimir la imagen a WebP.'));
          return;
        }
        resolve(blob);
      },
      'image/webp',
      quality
    );
  });
}

export async function uploadMenuAsset(params: {
  file: File;
  sedeId: string;
  folder: 'products' | 'branding';
  maxWidth?: number;
}): Promise<string> {
  const { file, sedeId, folder, maxWidth = MAX_WIDTH_PX } = params;
  const webpBlob = await compressImageToWebP(file, maxWidth, WEBP_QUALITY);

  const randomSuffix = Math.random().toString(36).slice(2, 8);
  const filePath = `${sedeId}/${folder}/${Date.now()}-${randomSuffix}.webp`;

  const { error: uploadError } = await supabase.storage
    .from(BUCKET_NAME)
    .upload(filePath, webpBlob, {
      contentType: 'image/webp',
      cacheControl: '3600',
      upsert: false,
    });

  if (uploadError) {
    console.error(uploadError.message);
    throw new Error(
      uploadError.message || 'No se pudo subir la imagen a Supabase Storage.'
    );
  }

  const { data } = supabase.storage.from(BUCKET_NAME).getPublicUrl(filePath);
  return data.publicUrl;
}
