import { apiUrl } from './api';

async function canvasCompressImage(
  file: File,
  targetMime: 'image/jpeg' | 'image/png' | 'image/webp',
  maxDim = 1400,
  quality = 0.82
): Promise<File | null> {
  if (typeof window === 'undefined' || typeof document === 'undefined') return null;

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Image decode failed'));
      el.src = objectUrl;
    });

    let width = img.naturalWidth || img.width;
    let height = img.naturalHeight || img.height;
    if (!width || !height) return null;

    if (width > maxDim || height > maxDim) {
      const ratio = Math.min(maxDim / width, maxDim / height);
      width = Math.max(1, Math.round(width * ratio));
      height = Math.max(1, Math.round(height * ratio));
    }

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    if (targetMime === 'image/jpeg') {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, width, height);
    }
    ctx.drawImage(img, 0, 0, width, height);

    const toBlobAsync = (mime: string, q?: number) =>
      new Promise<Blob | null>((resolve) => {
        canvas.toBlob((blob) => resolve(blob), mime, q);
      });

    let blob = await toBlobAsync(targetMime, targetMime === 'image/png' ? undefined : quality);
    if (!blob && targetMime !== 'image/jpeg') {
      blob = await toBlobAsync('image/jpeg', quality);
    }
    if (!blob) return null;

    // Step down quality once if still over 380KB so storefront & uploads stay fast on mobile
    if (blob.size > 380 * 1024 && blob.type !== 'image/png') {
      const smaller = await toBlobAsync('image/jpeg', 0.68);
      if (smaller && smaller.size < blob.size) {
        blob = smaller;
      }
    }

    const ext =
      blob.type === 'image/png'
        ? '.png'
        : blob.type === 'image/webp'
          ? '.webp'
          : '.jpg';
    const baseName = (file.name || 'image').replace(/\.[^.]+$/, '');
    return new File([blob], `${baseName}${ext}`, { type: blob.type || targetMime });
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function prepareImageFileForUpload(file: File): Promise<File> {
  const mime = (file.type || '').toLowerCase();

  // Preserve small transparent PNG / animated GIF / small JPEG/WEBP untouched
  if (
    (mime === 'image/png' || mime === 'image/gif') &&
    file.size > 0 &&
    file.size <= 450 * 1024
  ) {
    return file;
  }
  if (
    ['image/jpeg', 'image/jpg', 'image/webp'].includes(mime) &&
    file.size > 0 &&
    file.size <= 280 * 1024
  ) {
    return file;
  }

  // Compress larger photos (>280KB) or uncommon formats (HEIC/BMP/etc.) to fast JPEG (~80-320KB)
  const compressed = await canvasCompressImage(file, 'image/jpeg', 1080, 0.8);
  if (compressed && compressed.size > 0) {
    return compressed;
  }

  return file;
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(new Error('Imeshindwa kusoma faili la picha.'));
    reader.readAsDataURL(file);
  });
}

export interface AdminImageUploadTarget {
  packageId?: number;
  websiteField?: 'hero_image_url' | 'logo_url';
}

async function postMultipartMedia(
  authToken: string,
  file: File,
  target?: AdminImageUploadTarget
) {
  const form = new FormData();
  if (target?.packageId) {
    form.append('packageId', String(target.packageId));
  }
  if (target?.websiteField) {
    form.append('websiteField', target.websiteField);
  }
  form.append('file', file, file.name || 'image.jpg');

  const res = await fetch(apiUrl('/api/admin/media/upload'), {
    method: 'POST',
    headers: { Authorization: `Bearer ${authToken}` },
    body: form,
  });

  const text = await res.text();
  let data: { url?: string; error?: string; persisted?: boolean } = {};
  try {
    data = JSON.parse(text);
  } catch {
    data = {
      error: res.ok
        ? 'Majibu ya server hayakuwa sahihi.'
        : `Hitilafu ya server (${res.status}) wakati wa kupakia picha.`,
    };
  }

  return { res, data };
}

async function postJsonMediaFallback(
  authToken: string,
  file: File,
  target?: AdminImageUploadTarget
) {
  const dataUrl = await fileToDataUrl(file);
  const res = await fetch(apiUrl('/api/admin/media/upload-json'), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${authToken}`,
    },
    body: JSON.stringify({
      filename: file.name || 'image.jpg',
      dataUrl,
      packageId: target?.packageId,
      websiteField: target?.websiteField,
    }),
  });

  const text = await res.text();
  let data: { url?: string; error?: string; persisted?: boolean } = {};
  try {
    data = JSON.parse(text);
  } catch {
    data = {
      error: `Imeshindwa kupakia picha (${res.status}).`,
    };
  }
  return { res, data };
}

export interface UploadAdminImageResult {
  url: string;
  persisted: boolean;
}

export async function uploadAdminImage(
  authToken: string,
  file: File,
  target?: AdminImageUploadTarget
): Promise<UploadAdminImageResult> {
  if (!authToken) {
    throw new Error('Kikao cha admin kimeisha. Tafadhali ingia tena.');
  }

  const prepared = await prepareImageFileForUpload(file);

  try {
    const { res, data } = await postMultipartMedia(authToken, prepared, target);
    if (res.ok && data.url) {
      return { url: data.url, persisted: Boolean(data.persisted) };
    }

    if (res.status === 401) {
      throw new Error('Kikao cha admin kimeisha muda wake. Tafadhali ingia tena.');
    }

    // If multipart was rejected by server format check (400), re-encode cleanly to JPEG and retry
    if (res.status === 400) {
      const jpgFallback = await canvasCompressImage(file, 'image/jpeg', 1400, 0.82);
      if (jpgFallback) {
        const retry = await postMultipartMedia(authToken, jpgFallback, target);
        if (retry.res.ok && retry.data.url) {
          return { url: retry.data.url, persisted: Boolean(retry.data.persisted) };
        }
      }
    }

    // Fallback to JSON upload if multipart hit proxy/server issue (413, 5xx, non-JSON)
    if (res.status === 413 || res.status >= 500 || !data.url) {
      const jsonTargetFile =
        prepared.size > 1.8 * 1024 * 1024
          ? (await canvasCompressImage(file, 'image/jpeg', 1200, 0.72)) || prepared
          : prepared;
      const jsonTry = await postJsonMediaFallback(authToken, jsonTargetFile, target);
      if (jsonTry.res.ok && jsonTry.data.url) {
        return { url: jsonTry.data.url, persisted: Boolean(jsonTry.data.persisted) };
      }
      if (jsonTry.res.status === 401) {
        throw new Error('Kikao cha admin kimeisha muda wake. Tafadhali ingia tena.');
      }
      throw new Error(jsonTry.data.error || data.error || 'Imeshindwa kupakia picha kwenye server.');
    }

    throw new Error(data.error || 'Imeshindwa kupakia picha mpya.');
  } catch (err) {
    if (err instanceof Error && err.message.includes('Kikao cha admin')) {
      throw err;
    }
    // Network/multipart transport error -> try JSON fallback once
    try {
      const fallbackFile =
        prepared.size > 1.8 * 1024 * 1024
          ? (await canvasCompressImage(file, 'image/jpeg', 1200, 0.72)) || prepared
          : prepared;
      const jsonTry = await postJsonMediaFallback(authToken, fallbackFile, target);
      if (jsonTry.res.ok && jsonTry.data.url) {
        return { url: jsonTry.data.url, persisted: Boolean(jsonTry.data.persisted) };
      }
      throw new Error(jsonTry.data.error || 'Imeshindwa kupakia picha kwenye server.');
    } catch (fallbackErr) {
      throw fallbackErr instanceof Error
        ? fallbackErr
        : new Error('Hitilafu ya mtandao wakati wa kupakia picha.');
    }
  }
}
