import { db, storage } from '@/shared/services/firebase';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { getDownloadURL, ref, uploadBytesResumable } from 'firebase/storage';

const MAX_SIZE_BYTES = 5 * 1024 * 1024;
const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

export function validateAvatarFile(file: File): string | null {
  if (!ALLOWED_TYPES.includes(file.type)) {
    return 'Please choose a JPEG, PNG, WebP, or GIF image.';
  }
  if (file.size > MAX_SIZE_BYTES) {
    return 'Image must be smaller than 5MB.';
  }
  return null;
}

export async function uploadAvatar(
  userId: string,
  file: Blob,
  onProgress?: (percent: number) => void,
): Promise<string> {
  const avatarRef = ref(storage, `avatars/${userId}`);
  const uploadTask = uploadBytesResumable(avatarRef, file, {
    contentType: file.type || 'image/jpeg',
    cacheControl: 'public, max-age=3600',
  });

  const photoURL = await new Promise<string>((resolve, reject) => {
    uploadTask.on(
      'state_changed',
      (snapshot) => {
        const progress = Math.round((snapshot.bytesTransferred / snapshot.totalBytes) * 100);
        onProgress?.(progress);
      },
      reject,
      () => {
        getDownloadURL(uploadTask.snapshot.ref).then(resolve, reject);
      },
    );
  });

  await setDoc(doc(db, 'users', userId), {
    photoURL,
    updatedAt: serverTimestamp(),
  }, { merge: true });

  return photoURL;
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Could not read the selected photo.'));
      }
    };
    reader.onerror = () => reject(reader.error ?? new Error('Could not read the selected photo.'));
    reader.readAsDataURL(blob);
  });
}
