import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '@/shared/components/Button';
import { Input } from '@/shared/components/Input';
import { AuthShell } from '@/features/auth/components/AuthShell';
import { ROUTES } from '@/shared/constants/routes';

function UserIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2" />
      <circle cx="12" cy="7" r="4" />
    </svg>
  );
}

function MailIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <rect x="2" y="4" width="20" height="16" rx="2" />
      <path d="M2 7l10 6 10-6" />
    </svg>
  );
}

function LockIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <rect x="3" y="11" width="18" height="10" rx="2" />
      <path d="M7 11V7a5 5 0 0110 0v4" />
    </svg>
  );
}

export default function SignUpPage() {
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');

    if (!displayName || !email || !password) {
      setError('Please fill in all fields');
      return;
    }

    if (password.length < 6) {
      setError('Password must be at least 6 characters');
      return;
    }

    setLoading(true);

    try {
      const { auth } = await import('@/shared/services/firebase');
      const { createUserWithEmailAndPassword, updateProfile: updateFirebaseProfile } = await import('firebase/auth');

      const userCredential = await createUserWithEmailAndPassword(auth, email, password);

      try {
        // Sets displayName on the Firebase Auth user itself so it's
        // correct everywhere downstream. This races with the app's auth
        // listener, which creates the Firestore profile document as soon
        // as it observes the new session — it may run before this finishes
        // propagating, so a merge-write patches the Firestore doc directly
        // too (idempotent and safe whether or not the doc exists yet).
        await updateFirebaseProfile(userCredential.user, { displayName });
        const { db } = await import('@/shared/services/firebase');
        const { doc, setDoc } = await import('firebase/firestore');
        await setDoc(doc(db, 'users', userCredential.user.uid), { displayName }, { merge: true });
      } catch {
        // Non-fatal — the account itself is fully usable either way.
      }
      // Don't navigate here — GuestGuard redirects to Home once the app's
      // auth listener picks up the new session.
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Sign up failed';
      if (message.includes('email-already-in-use')) {
        setError('An account with this email already exists');
      } else if (message.includes('weak-password')) {
        setError('Password is too weak');
      } else {
        setError('Sign up failed. Please try again.');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell
      title="Create your account"
      subtitle="Join and start watching in seconds"
      footer={
        <p className="text-body-sm text-text-secondary">
          Already have an account?{' '}
          <Link to={ROUTES.LOGIN} className="text-accent-light hover:text-accent font-medium hover:underline">
            Sign in
          </Link>
        </p>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <Input
          label="Display Name"
          type="text"
          placeholder="Your Name"
          value={displayName}
          onChange={(e) => setDisplayName(e.target.value)}
          autoComplete="name"
          icon={<UserIcon />}
        />
        <Input
          label="Email"
          type="email"
          placeholder="you@example.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          autoComplete="email"
          icon={<MailIcon />}
        />
        <Input
          label="Password"
          type="password"
          placeholder="••••••••"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="new-password"
          icon={<LockIcon />}
          helperText="At least 6 characters"
        />

        {error && (
          <p className="text-body-sm text-red-400 text-center bg-red-500/10 border border-red-500/20 rounded-glass py-2 px-3">
            {error}
          </p>
        )}

        <Button type="submit" fullWidth size="lg" isLoading={loading}>
          Create Account
        </Button>
      </form>
    </AuthShell>
  );
}
