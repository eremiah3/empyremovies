import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { GlassPanel } from '@/shared/components/GlassPanel';
import { Button } from '@/shared/components/Button';
import { Input } from '@/shared/components/Input';
import { ROUTES } from '@/shared/constants/routes';
import { APP_NAME } from '@/shared/constants/config';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess(false);

    if (!email) {
      setError('Please enter your email');
      return;
    }

    setLoading(true);

    try {
      const { auth } = await import('@/shared/services/firebase');
      const { sendPasswordResetEmail } = await import('firebase/auth');
      await sendPasswordResetEmail(auth, email);
      setSuccess(true);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Reset failed';
      if (message.includes('user-not-found')) {
        setError('No account found with this email');
      } else {
        setError('Failed to send reset email. Please try again.');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-surface-dark p-4">
      <GlassPanel className="w-full max-w-md">
        <h1 className="text-display-md font-display text-center mb-2 text-gradient">
          {APP_NAME}
        </h1>
        <p className="text-body-sm text-text-secondary text-center mb-6">Reset your password</p>

        {success ? (
          <div className="text-center">
            <p className="text-body text-green-400 mb-4">
              Password reset email sent! Check your inbox.
            </p>
            <Link to={ROUTES.LOGIN}>
              <Button variant="primary">Back to Sign In</Button>
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <Input
              label="Email"
              type="email"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />

            {error && (
              <p className="text-body-sm text-red-400 text-center">{error}</p>
            )}

            <Button type="submit" fullWidth isLoading={loading}>
              Send Reset Link
            </Button>
          </form>
        )}

        <p className="text-body-sm text-text-secondary text-center mt-6">
          <Link to={ROUTES.LOGIN} className="text-accent hover:underline">
            Back to sign in
          </Link>
        </p>
      </GlassPanel>
    </div>
  );
}