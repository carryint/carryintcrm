import { supabase } from './supabase';

export const STORAGE_BUCKET = 'carryint_storage';

/**
 * Converts a base64 Data URL string to a standard File or Blob
 */
export const dataUrlToBlob = (dataUrl: string): { blob: Blob; mimeType: string } | null => {
  try {
    const arr = dataUrl.split(',');
    if (arr.length < 2) return null;
    const mimeMatch = arr[0].match(/:(.*?);/);
    const mimeType = mimeMatch ? mimeMatch[1] : 'application/octet-stream';
    const bstr = atob(arr[1]);
    let n = bstr.length;
    const u8arr = new Uint8Array(n);
    while (n--) {
      u8arr[n] = bstr.charCodeAt(n);
    }
    return { blob: new Blob([u8arr], { type: mimeType }), mimeType };
  } catch (err) {
    console.warn('[supabaseStorage] Failed to convert dataUrl to Blob:', err);
    return null;
  }
};

/**
 * Checks if a string is a base64 data URL
 */
export const isBase64DataUrl = (url: string | null | undefined): boolean => {
  return typeof url === 'string' && url.startsWith('data:');
};

/**
 * Checks if a string is an external/storage HTTPS URL
 */
export const isStorageUrl = (url: string | null | undefined): boolean => {
  return typeof url === 'string' && (url.startsWith('http://') || url.startsWith('https://'));
};

export interface StorageUploadResult {
  url: string;
  path?: string;
  error?: string;
  usedFallback?: boolean;
}

/**
 * Uploads a File or Blob to Supabase Storage bucket
 * Returns public URL if successful, or error details
 */
export const uploadFileToStorage = async (
  file: File | Blob,
  folder = 'assets',
  customFileName?: string
): Promise<StorageUploadResult> => {
  try {
    let extension = 'png';
    let mimeType = file.type || 'image/png';

    if (file instanceof File && file.name) {
      const parts = file.name.split('.');
      if (parts.length > 1) {
        extension = parts.pop()!.toLowerCase();
      }
    } else if (mimeType.includes('/')) {
      extension = mimeType.split('/')[1].replace('jpeg', 'jpg');
    }

    const uniqueId = Math.random().toString(36).substring(2, 9);
    const baseName = customFileName 
      ? customFileName.replace(/[^a-zA-Z0-9_-]/g, '_') 
      : `file_${Date.now()}_${uniqueId}`;
    const filePath = `${folder}/${baseName}.${extension}`;

    const { data, error } = await supabase.storage
      .from(STORAGE_BUCKET)
      .upload(filePath, file, {
        contentType: mimeType,
        upsert: true
      });

    if (error) {
      console.warn(`[supabaseStorage] Upload error for "${filePath}":`, error.message);
      return { url: '', error: error.message };
    }

    const { data: pubData } = supabase.storage
      .from(STORAGE_BUCKET)
      .getPublicUrl(data.path);

    const publicUrl = pubData?.publicUrl || '';
    return { url: publicUrl, path: data.path };
  } catch (err: any) {
    console.error('[supabaseStorage] Exception during upload:', err);
    return { url: '', error: err?.message || 'Upload exception' };
  }
};

/**
 * Uploads a base64 data URL string directly to Supabase Storage
 */
export const uploadBase64ToStorage = async (
  dataUrl: string,
  folder = 'assets',
  fileName = 'asset'
): Promise<StorageUploadResult> => {
  const converted = dataUrlToBlob(dataUrl);
  if (!converted) {
    return { url: '', error: 'Invalid base64 data URL' };
  }
  return uploadFileToStorage(converted.blob, folder, fileName);
};

/**
 * Checks if the Supabase storage bucket is accessible
 */
export const testStorageBucketAvailable = async (): Promise<boolean> => {
  try {
    const { data, error } = await supabase.storage.from(STORAGE_BUCKET).list('', { limit: 1 });
    return !error;
  } catch {
    return false;
  }
};
