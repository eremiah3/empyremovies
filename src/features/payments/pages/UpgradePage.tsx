import { PricingCards } from '@/features/payments/components/PricingCards';

export default function UpgradePage() {
  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
      <div className="text-center mb-10">
        <h1 className="text-display-md font-display font-semibold text-text-primary mb-2">
          Upgrade to Premium
        </h1>
        <p className="text-body text-text-secondary max-w-xl mx-auto">
          Unlock our curated Premium titles, ad-free browsing, and everything Premium has to offer.
        </p>
      </div>
      <PricingCards />
    </div>
  );
}
