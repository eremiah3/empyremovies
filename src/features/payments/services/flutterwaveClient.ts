import { FLUTTERWAVE_PUBLIC_KEY, PREMIUM_PRICE_NGN } from '@/shared/constants/api';

interface FlutterwaveConfig {
  public_key: string;
  tx_ref: string;
  amount: number;
  currency: string;
  customer: {
    email: string;
    name: string;
  };
  customizations: {
    title: string;
    description: string;
    logo: string;
  };
  callback: (response: { status: string; transaction_id?: string; tx_ref: string }) => void;
  onclose: () => void;
}

declare global {
  interface Window {
    FlutterwaveCheckout?: (config: FlutterwaveConfig) => void;
  }
}

export function initiateFlutterwavePayment(params: {
  email: string;
  name: string;
  userId: string;
  onSuccess: (transactionId: string, reference: string) => void;
  onError: (error: string) => void;
  onClose: () => void;
}) {
  const { email, name, userId, onSuccess, onError, onClose } = params;

  // Generate unique transaction reference
  const txRef = `ETM-${userId.slice(0, 8)}-${Date.now()}`;

  // Check if Flutterwave SDK is loaded
  if (typeof window.FlutterwaveCheckout !== 'function') {
    // Load the Flutterwave SDK dynamically
    const script = document.createElement('script');
    script.src = 'https://checkout.flutterwave.com/v3.js';
    script.async = true;

    script.onload = () => {
      openFlutterwaveModal({ email, name, txRef, onSuccess, onError, onClose });
    };

    script.onerror = () => {
      onError('Failed to load payment gateway. Please try again.');
    };

    document.body.appendChild(script);
  } else {
    openFlutterwaveModal({ email, name, txRef, onSuccess, onError, onClose });
  }
}

function openFlutterwaveModal(params: {
  email: string;
  name: string;
  txRef: string;
  onSuccess: (transactionId: string, reference: string) => void;
  onError: (error: string) => void;
  onClose: () => void;
}) {
  const { email, name, txRef, onSuccess, onError, onClose } = params;

  if (typeof window.FlutterwaveCheckout !== 'function') {
    onError('Payment gateway not available');
    return;
  }

  window.FlutterwaveCheckout({
    public_key: FLUTTERWAVE_PUBLIC_KEY,
    tx_ref: txRef,
    amount: PREMIUM_PRICE_NGN,
    currency: 'NGN',
    customer: {
      email,
      name,
    },
    customizations: {
      title: 'ETMovies Premium',
      description: '30-day premium subscription',
      logo: window.location.origin + '/favicon.svg',
    },
    callback: (response) => {
      if (response.status === 'successful' || response.status === 'completed') {
        onSuccess(response.transaction_id ?? txRef, response.tx_ref);
      } else {
        onError('Payment was not completed');
      }
    },
    onclose: () => {
      onClose();
    },
  });
}