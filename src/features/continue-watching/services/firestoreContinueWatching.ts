import { db } from '@/shared/services/firebase';
import {
  doc,
  setDoc,
  getDocs,
  deleteDoc,
  collection,
  query,
  where,
  limit,
  serverTimestamp,
} from 'firebase/firestore';
import type { ContinueWatchingDocument, MediaType } from '@/shared/types/common';

const COLLECTION = 'continueWatching';

export async function getContinueWatching(userId: string, maxItems: number = 10): Promise<ContinueWatchingDocument[]> {
  // Fetch items for this user without server-side orderBy (avoids composite index requirement)
  const q = query(
    collection(db, COLLECTION),
    where('userId', '==', userId),
    limit(50),
  );
  const snapshot = await getDocs(q);
  const items = snapshot.docs.map((d) => ({ id: d.id, ...d.data() } as ContinueWatchingDocument));

  // Sort by updatedAt descending (client-side) and limit
  return items
    .sort((a, b) => {
      const aTime = a.updatedAt?.toMillis?.() ?? 0;
      const bTime = b.updatedAt?.toMillis?.() ?? 0;
      return bTime - aTime;
    })
    .slice(0, maxItems);
}

export async function upsertContinueWatching(
  userId: string,
  mediaType: MediaType,
  mediaId: number,
  data: {
    title: string;
    posterPath: string | null;
    backdropPath: string | null;
    season?: number;
    episode?: number;
    progress: number;
    duration: number;
  },
): Promise<void> {
  const docId = `${userId}_${mediaType}_${mediaId}${data.season ? `_s${data.season}` : ''}${data.episode ? `_e${data.episode}` : ''}`;
  const docRef = doc(db, COLLECTION, docId);

  await setDoc(
    docRef,
    {
      id: docId,
      userId,
      mediaType,
      mediaId,
      title: data.title,
      posterPath: data.posterPath,
      backdropPath: data.backdropPath,
      season: data.season ?? null,
      episode: data.episode ?? null,
      progress: data.progress,
      duration: data.duration,
      percentage: data.duration > 0 ? Math.round((data.progress / data.duration) * 100) : 0,
      updatedAt: serverTimestamp(),
    },
    { merge: true },
  );
}

export async function removeContinueWatching(
  userId: string,
  mediaType: MediaType,
  mediaId: number,
  season?: number,
  episode?: number,
): Promise<void> {
  const docId = `${userId}_${mediaType}_${mediaId}${season ? `_s${season}` : ''}${episode ? `_e${episode}` : ''}`;
  await deleteDoc(doc(db, COLLECTION, docId));
}
