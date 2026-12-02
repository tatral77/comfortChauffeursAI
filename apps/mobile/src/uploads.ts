import * as DocumentPicker from 'expo-document-picker';
import { api } from './api/client';
import { authStorage } from './auth/storage';

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
const ALLOWED = ['application/pdf', 'image/jpeg', 'image/png'];

export interface PickedFile {
  uri: string;
  name: string;
  size: number;
  mimeType: string;
}

/** Opens the phone's file picker for a PDF, JPEG or PNG up to 10 MB. Returns null if the person cancels. Throws a readable message if the file is not allowed. */
export async function pickDocument(): Promise<PickedFile | null> {
  const res = await DocumentPicker.getDocumentAsync({ type: ALLOWED, copyToCacheDirectory: true, multiple: false });
  if (res.canceled || !res.assets?.length) return null;
  const a = res.assets[0];
  const mimeType = (a.mimeType || '').toLowerCase() || (/\.pdf$/i.test(a.name) ? 'application/pdf' : /\.png$/i.test(a.name) ? 'image/png' : /\.jpe?g$/i.test(a.name) ? 'image/jpeg' : '');
  if (!ALLOWED.includes(mimeType)) throw new Error('Choose a PDF, JPEG or PNG file.');
  if (!a.size || a.size > MAX_UPLOAD_BYTES) throw new Error('The file must be between 1 byte and 10 MB.');
  return { uri: a.uri, name: a.name, size: a.size, mimeType };
}

export interface UploadMeta {
  documentType: string;
  documentName?: string;
  expiryDate?: string; // YYYY-MM-DD
  vehicleId?: string;
}

/**
 * The same two steps the website uses: tell the server about the file (it chooses the storage place), then send the bytes.
 * The server checks the type, size and content and scans for viruses before anything is stored. Returns the stored document.
 */
export async function uploadComplianceDocument(file: PickedFile, meta: UploadMeta): Promise<any> {
  const init = await api.request<any>('/api/v1/providers/documents/uploads', {
    method: 'POST',
    body: JSON.stringify({
      documentType: meta.documentType,
      documentName: (meta.documentName || file.name).slice(0, 150),
      mimeType: file.mimeType,
      sizeBytes: file.size,
      expiryDate: meta.expiryDate || undefined,
      vehicleId: meta.vehicleId || undefined
    })
  });
  const blob = await (await fetch(file.uri)).blob();
  const token = await authStorage.getToken();
  let res: Response;
  try {
    res = await fetch(`${api.getBaseUrl()}${init.upload.path}`, {
      method: 'PUT',
      headers: { 'Content-Type': file.mimeType, Accept: 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: blob
    });
  } catch {
    throw new Error('Network connection failed while sending the file. Please try again.');
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const m = body?.error?.message ?? body?.message;
    throw new Error(Array.isArray(m) ? m.join(', ') : m || 'The upload failed. Please try again.');
  }
  return body;
}
