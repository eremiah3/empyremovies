import { db } from '@/shared/services/firebase';
import {
  doc,
  setDoc,
  getDocs,
  deleteDoc,
  collection,
  query,
  where,
  orderBy,
  serverTimestamp,
} from 'firebase/firestore';
import type { FavoritesDocument, MediaType } from '@/shared/types/common';

const COLLECTION = 'favorites';

export async function getFavorites(userId: string): Promise<FavoritesDocument[]> {
  const q = query(
    collection(db, COLLECTION),
    where('userId', '==', userId),
    orderBy('addedAt', 'desc'),
  );
  const snapshot = await getDocs(q);
  return snapshot.docs.map((d) => ({ id: d.id, ...d.data() } as FavoritesDocument));
}

export async function addToFavorites(
  userId: string,
  mediaType: MediaType,
  mediaId: number,
  title: string,
  posterPath: string | null,
): Promise<void> {
  const docId = `${userId}_${mediaType}_${mediaId}`;
  const docRef = doc(db, COLLECTION, docId);

  await setDoc(docRef, {
    id: docId,
    userId,
    mediaType,
    mediaId,
    title,
    posterPath,
    addedAt: serverTimestamp(),
  });
}

export async function removeFromFavorites(
  userId: string,
  mediaType: MediaType,
  mediaId: number,
): Promise<void> {
  const docId = `${userId}_${mediaType}_${mediaId}`;
  await deleteDoc(doc(db, COLLECTION, docId));
}

export async function isInFavorites(
  userId: string,
  mediaType: MediaType,
  mediaId: number,
): Promise<boolean> {
  const docId = `${userId}_${mediaType}_${mediaId}`;
  const { getDoc } = await import('firebase/firestore');
  const snapshot = await getDoc(doc(db, COLLECTION, docId));
  return snapshot.exists();
}