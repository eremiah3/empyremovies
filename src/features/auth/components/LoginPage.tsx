import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '@/shared/components/Button';
import { Input } from '@/shared/components/Input';
import { AuthShell } from '@/features/auth/components/AuthShell';
import { ROUTES } from '@/shared/constants/routes';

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

export default function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');

    if (!email || !password) {
      setError('Please fill in all fields');
      return;
    }

    setLoading(true);

    try {
      const { auth } = await import('@/shared/services/firebase');
      const { signInWithEmailAndPassword } = await import('firebase/auth');
      await signInWithEmailAndPassword(auth, email, password);
      // Don't navigate here — GuestGuard redirects to Home once the app's
      // auth listener picks up the new session. Navigating immediately races
      // that listener and can bounce the user straight back to /login.
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Login failed';
      if (message.includes('user-not-found') || message.includes('wrong-password')) {
        setError('Invalid email or password');
      } else if (message.includes('too-many-requests')) {
        setError('Too many attempts. Please try again later.');
      } else {
        setError('Login failed. Please try again.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    setError('');
    setLoading(true);

    try {
      const { auth } = await import('@/shared/services/firebase');
      const { signInWithPopup, signInWithRedirect, GoogleAuthProvider } = await import('firebase/auth');
      const provider = new GoogleAuthProvider();

      // Try popup first (works on desktop), fall back to redirect for mobile/Safari
      try {
        await signInWithPopup(auth, provider);
      } catch (popupErr) {
        const popupMsg = popupErr instanceof Error ? popupErr.message : '';
        // Popup blocked or unavailable on mobile — use redirect instead
        if (popupMsg.includes('popup-blocked') || popupMsg.includes('popup closed') ||
            popupMsg.includes('auth/popup-blocked') || popupMsg.includes('auth/popup-closed-by-user')) {
          await signInWithRedirect(auth, provider);
          return; // Page will redirect, nothing more to do here
        }
        throw popupErr; // Re-throw unexpected errors
      }
      // See note above — GuestGuard handles the redirect once auth state updates.
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Google login failed';
      if (!message.includes('popup-closed') && !message.includes('redirect')) {
        setError('Google login failed. Please try again.');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell
      title="Welcome back"
      subtitle="Sign in to continue watching"
      footer={
        <>
          <p className="text-body-sm text-text-secondary">
            Don't have an account?{' '}
            <Link to={ROUTES.SIGNUP} className="text-accent-light hover:text-accent font-medium hover:underline">
              Sign up
            </Link>
          </p>
          <p className="text-body-xs mt-2">
            <Link to={ROUTES.FORGOT_PASSWORD} className="text-text-muted hover:text-accent-light transition-colors">
              Forgot password?
            </Link>
          </p>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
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
          autoComplete="current-password"
          icon={<LockIcon />}
        />

        {error && (
          <p className="text-body-sm text-red-400 text-center bg-red-500/10 border border-red-500/20 rounded-glass py-2 px-3">
            {error}
          </p>
        )}

        <Button type="submit" fullWidth size="lg" isLoading={loading}>
          Sign In
        </Button>
      </form>

      <div className="relative my-6">
        <div className="absolute inset-0 flex items-center">
          <div className="w-full border-t border-glass-border" />
        </div>
        <div className="relative flex justify-center text-body-xs">
          <span className="bg-glass-elevated px-3 text-text-muted rounded-full">or continue with</span>
        </div>
      </div>

      <Button
        variant="secondary"
        fullWidth
        size="lg"
        onClick={handleGoogleLogin}
        isLoading={loading}
      >
        <svg width="18" height="18" viewBox="0 0 24 24">
          <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 01-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z" />
          <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
          <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
          <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
        </svg>
        Continue with Google
      </Button>
    </AuthShell>
  );
}
