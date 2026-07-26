import { auth, db } from '@/shared/services/firebase';
import { sendEmailVerification } from 'firebase/auth';
import { doc, updateDoc, serverTimestamp } from 'firebase/firestore';

export async function sendVerificationEmail(): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('You must be signed in to verify your email.');
  await sendEmailVerification(user);
}

// Reloads the live Firebase Auth user (which picks up a verification that
// happened in another tab/device since this session started) and mirrors
// the result into Firestore. The login-time sync in userSyncService only
// catches this on the *next* login — this lets a user confirm it without
// signing out and back in.
export async function refreshVerificationStatus(): Promise<boolean> {
  const user = auth.currentUser;
  if (!user) throw new Error('You must be signed in to check verification status.');

  await user.reload();
  const verified = user.emailVerified;

  await updateDoc(doc(db, 'users', user.uid), {
    emailVerified: verified,
    updatedAt: serverTimestamp(),
  });

  return verified;
}
