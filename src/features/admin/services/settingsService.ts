import { db } from '@/shared/services/firebase';
import { doc, getDoc, setDoc, onSnapshot, serverTimestamp } from 'firebase/firestore';

const COLLECTION = 'appSettings';
const MAINTENANCE_DOC = 'maintenance';

export async function getMaintenanceMode(): Promise<boolean> {
  const snap = await getDoc(doc(db, COLLECTION, MAINTENANCE_DOC));
  return snap.exists() ? Boolean(snap.data().enabled) : false;
}

export async function setMaintenanceMode(enabled: boolean, adminId: string): Promise<void> {
  await setDoc(doc(db, COLLECTION, MAINTENANCE_DOC), {
    enabled,
    updatedBy: adminId,
    updatedAt: serverTimestamp(),
  });
}

// Live-subscribes so a toggle takes effect for already-logged-in users
// without requiring a refresh.
export function subscribeMaintenanceMode(callback: (enabled: boolean) => void): () => void {
  return onSnapshot(doc(db, COLLECTION, MAINTENANCE_DOC), (snap) => {
    callback(snap.exists() ? Boolean(snap.data().enabled) : false);
  });
}
