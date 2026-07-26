import { db } from '@/shared/services/firebase';
import {
  doc,
  setDoc,
  getDoc,
  getDocs,
  deleteDoc,
  collection,
  query,
  orderBy,
  serverTimestamp,
  Timestamp,
} from 'firebase/firestore';
import type { MediaType } from '@/shared/types/common';
import { clearPremiumCache } from './premiumService';

const COLLECTION = 'premiumMovies';

export interface PremiumMovieDocument {
  id: string;
  tmdbId: number;
  mediaType: MediaType;
  tier: 'individual' | 'featured' | 'vip';
  title: string | null;
  expiresAt: Timestamp | null;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export async function getPremiumMovies(): Promise<PremiumMovieDocument[]> {
  const q = query(collection(db, COLLECTION), orderBy('createdAt', 'desc'));
  const snapshot = await getDocs(q);
  return snapshot.docs.map((d) => {
    const data = d.data();
    return {
      id: d.id,
      tmdbId: data.tmdbId,
      mediaType: data.mediaType as MediaType,
      tier: data.tier as 'individual' | 'featured' | 'vip',
      title: data.title ?? null,
      expiresAt: data.expiresAt ?? null,
      createdAt: data.createdAt,
      updatedAt: data.updatedAt,
    } as PremiumMovieDocument;
  });
}

export async function addPremiumMovie(params: {
  tmdbId: number;
  mediaType: MediaType;
  tier: 'individual' | 'featured' | 'vip';
  title: string | null;
  expiresAt: Date | null;
}): Promise<void> {
  const docRef = doc(collection(db, COLLECTION));
  await setDoc(docRef, {
    tmdbId: params.tmdbId,
    mediaType: params.mediaType,
    tier: params.tier,
    title: params.title,
    expiresAt: params.expiresAt ? Timestamp.fromDate(params.expiresAt) : null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  clearPremiumCache();
}

export async function removePremiumMovie(tmdbId: number, mediaType: MediaType): Promise<void> {
  const snapshot = await getDocs(query(collection(db, COLLECTION)));
  for (const d of snapshot.docs) {
    const data = d.data();
    if (data.tmdbId === tmdbId && data.mediaType === mediaType) {
      await deleteDoc(doc(db, COLLECTION, d.id));
    }
  }
  clearPremiumCache();
}

export function isEntryCurrentlyActive(entry: PremiumMovieDocument): boolean {
  if (!entry.expiresAt) return true;
  return entry.expiresAt.toDate() > new Date();
}