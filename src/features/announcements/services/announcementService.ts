import { db } from '@/shared/services/firebase';
import {
  doc,
  addDoc,
  updateDoc,
  deleteDoc,
  getDocs,
  collection,
  query,
  where,
  orderBy,
  serverTimestamp,
} from 'firebase/firestore';
import type { AnnouncementDocument, UserRole } from '@/shared/types/common';

const COLLECTION = 'announcements';

const PRIORITY_WEIGHT: Record<AnnouncementDocument['priority'], number> = {
  high: 2,
  normal: 1,
  low: 0,
};

export async function getAllAnnouncements(): Promise<AnnouncementDocument[]> {
  const snapshot = await getDocs(query(collection(db, COLLECTION), orderBy('createdAt', 'desc')));
  return snapshot.docs.map((d) => ({ id: d.id, ...d.data() } as AnnouncementDocument));
}

// Announcements targeted at 'all' plus whatever matches the viewer's own
// role, filtered to the active scheduling window, highest priority first.
export async function getActiveAnnouncements(role: UserRole): Promise<AnnouncementDocument[]> {
  const snapshot = await getDocs(query(collection(db, COLLECTION), where('active', '==', true)));
  const now = Date.now();

  return snapshot.docs
    .map((d) => ({ id: d.id, ...d.data() } as AnnouncementDocument))
    .filter((a) => {
      if (a.targetAudience !== 'all' && a.targetAudience !== role) return false;
      if (a.startsAt && a.startsAt.toDate().getTime() > now) return false;
      if (a.expiresAt && a.expiresAt.toDate().getTime() < now) return false;
      return true;
    })
    .sort((a, b) => PRIORITY_WEIGHT[b.priority] - PRIORITY_WEIGHT[a.priority]);
}

export interface AnnouncementInput {
  title: string;
  content: string;
  bannerUrl: string | null;
  priority: AnnouncementDocument['priority'];
  targetAudience: AnnouncementDocument['targetAudience'];
  active: boolean;
  startsAt: Date;
  expiresAt: Date | null;
}

export async function createAnnouncement(data: AnnouncementInput, createdBy: string): Promise<string> {
  const docRef = await addDoc(collection(db, COLLECTION), {
    ...data,
    createdBy,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return docRef.id;
}

export async function updateAnnouncement(id: string, data: AnnouncementInput): Promise<void> {
  await updateDoc(doc(db, COLLECTION, id), {
    ...data,
    updatedAt: serverTimestamp(),
  });
}

export async function deleteAnnouncement(id: string): Promise<void> {
  await deleteDoc(doc(db, COLLECTION, id));
}
