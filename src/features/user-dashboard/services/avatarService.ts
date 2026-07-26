import { db } from '@/shared/services/firebase';
import { doc, updateDoc, serverTimestamp } from 'firebase/firestore';

const MAX_SIZE_BYTES = 5 * 1024 * 1024;
const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

// ─── Cloudinary config ────────────────────────────────────
// Cloud name and unsigned upload preset from the Cloudinary dashboard.
// The preset must be set to "Unsigned" mode (Settings → Upload → Upload
// presets) — that's what allows this browser code to upload directly
// without needing a secret API key exposed on the client.
const CLOUDINARY_CLOUD_NAME = 'pfa6errg';
const CLOUDINARY_UPLOAD_PRESET = 'etmovies_avatars';
const CLOUDINARY_UPLOAD_URL = `https://api.cloudinary.com/v1_1/${CLOUDINARY_CLOUD_NAME}/image/upload`;

export function validateAvatarFile(file: File): string | null {
  if (!ALLOWED_TYPES.includes(file.type)) {
    return 'Please choose a JPEG, PNG, WebP, or GIF image.';
  }
  if (file.size > MAX_SIZE_BYTES) {
    return 'Image must be smaller than 5MB.';
  }
  return null;
}

// Uploads the cropped avatar blob to Cloudinary (unsigned upload preset),
// then mirrors the resulting URL onto the Firestore profile doc. The
// Firebase Auth photoURL itself is updated separately by the caller, since
// that requires the live `auth.currentUser`, not just a uid.
//
// Uses XMLHttpRequest instead of fetch specifically because it's the only
// way to get real upload progress events in the browser — fetch has no
// upload progress API. The optional `onProgress` callback receives a 0–100
// number so the UI can display a real progress bar instead of an
// indefinite spinner.
export async function uploadAvatar(
  userId: string,
  file: Blob,
  onProgress?: (percent: number) => void,
): Promise<string> {
  const photoURL = await uploadToCloudinary(file, userId, onProgress);

  // Mirror the URL onto the Firestore user doc. This still goes through
  // the exact same `isProfileEdit()` security rule as before — Cloudinary
  // has no bearing on Firestore permissions, only on where the image
  // bytes themselves are stored.
  await updateDoc(doc(db, 'users', userId), {
    photoURL,
    updatedAt: serverTimestamp(),
  });

  return photoURL;
}

function uploadToCloudinary(
  file: Blob,
  userId: string,
  onProgress?: (percent: number) => void,
): Promise<string> {
  return new Promise((resolve, reject) => {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('upload_preset', CLOUDINARY_UPLOAD_PRESET);
    // NOTE: we deliberately do NOT send a custom `public_id` here. Some
    // Cloudinary accounts reject a client-supplied public_id on unsigned
    // uploads (it gets treated as requiring a signed request and fails
    // with a confusing "Unknown API key" error instead of a clear
    // permissions message). `folder` is safe for unsigned uploads and
    // keeps avatars organized; Cloudinary auto-generates a unique
    // public_id per upload. Since we always persist the full returned
    // `secure_url` to Firestore, we never depend on a predictable path.
    formData.append('folder', 'avatars');
    void userId; // kept as a param for future use (e.g. tagging/cleanup), unused in the request itself

    const xhr = new XMLHttpRequest();
    xhr.open('POST', CLOUDINARY_UPLOAD_URL);

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) {
        const percent = Math.round((event.loaded / event.total) * 100);
        onProgress?.(percent);
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          const response = JSON.parse(xhr.responseText);
          if (response.secure_url) {
            resolve(response.secure_url as string);
          } else {
            reject(new Error('Cloudinary response did not include a URL.'));
          }
        } catch {
          reject(new Error('Could not parse the upload response.'));
        }
      } else {
        let message = 'Upload failed. Please check your connection and try again.';
        try {
          const errorBody = JSON.parse(xhr.responseText);
          if (errorBody?.error?.message) message = errorBody.error.message;
        } catch {
          // response wasn't JSON — fall back to the default message
        }
        reject(new Error(message));
      }
    };

    xhr.onerror = () => {
      reject(new Error('Upload failed. Please check your connection and try again.'));
    };

    xhr.send(formData);
  });
}