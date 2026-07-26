import { useNavigate } from 'react-router-dom';
import { GlassModal } from '@/shared/components/GlassModal';
import { Button } from '@/shared/components/Button';
import { ROUTES } from '@/shared/constants/routes';
import { isEarlyAccessActive, getEarlyAccessRemainingText } from '@/features/premium/services/earlyAccessService';

interface PremiumGateProps {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  message?: string;
}

const BENEFITS = [
  { label: 'Unlimited Premium Movies', icon: '🎬' },
  { label: 'Unlimited Premium TV Shows', icon: '📺' },
  { label: 'No Ads (Future)', icon: '🚫' },
  { label: 'Early Access', icon: '⭐' },
  { label: 'HD Streaming', icon: '🎥' },
];

export function PremiumGate({
  isOpen,
  onClose,
  title = 'Premium Required',
  message = 'Unlock this movie by subscribing to ETMovies Premium.',
}: PremiumGateProps) {
  const navigate = useNavigate();
  const earlyAccessActive = isEarlyAccessActive();
  const remainingTime = getEarlyAccessRemainingText();

  const handleUpgrade = () => {
    onClose();
    navigate(ROUTES.UPGRADE);
  };

  return (
    <GlassModal isOpen={isOpen} onClose={onClose} title={title} size="sm">
      <div className="text-center py-2">
        {/* Premium Lock Icon */}
        <div className="w-16 h-16 rounded-full bg-premium/20 flex items-center justify-center mx-auto mb-4 ring-2 ring-premium/40">
          <svg width="32" height="32" viewBox="0 0 24 24" fill="currentColor" className="text-premium-light">
            <path d="M18 8h-1V6c0-2.76-2.24-5-5-5S7 3.24 7 6v2H6c-1.1 0-2 .9-2 2v10c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V10c0-1.1-.9-2-2-2zm-6 9c-1.1 0-2-.9-2-2s.9-2 2-2 2 .9 2 2-.9 2-2 2zm3.1-9H8.9V6c0-1.71 1.39-3.1 3.1-3.1s3.1 1.39 3.1 3.1v2z" />
          </svg>
        </div>

        <p className="text-body text-text-secondary mb-4">
          {message}
        </p>

        {/* Early Access Banner */}
        {earlyAccessActive && (
          <div className="mb-6 p-3 rounded-xl bg-gradient-to-r from-premium/20 to-accent/10 border border-premium/30">
            <p className="text-body-sm font-semibold text-premium-light">
              🎉 Early Access is Active!
            </p>
            <p className="text-body-xs text-text-secondary mt-1">
              All Premium content is currently free for everyone.
              <br />
              <span className="text-premium-light font-medium">{remainingTime} remaining</span>
            </p>
          </div>
        )}

        {/* Benefits */}
        <div className="text-left space-y-2.5 mb-6">
          {BENEFITS.map((benefit) => (
            <div key={benefit.label} className="flex items-center gap-3">
              <span className="text-lg">{benefit.icon}</span>
              <span className="text-body-sm text-text-primary">{benefit.label}</span>
            </div>
          ))}
        </div>

        <div className="mt-6 space-y-3">
          <Button variant="primary" fullWidth onClick={handleUpgrade}>
            {earlyAccessActive ? 'Start Watching Free' : 'Upgrade Now'}
          </Button>
          <Button variant="ghost" fullWidth onClick={onClose}>
            Maybe Later
          </Button>
        </div>
      </div>
    </GlassModal>
  );
}