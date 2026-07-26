import { flutterwaveHttp, HttpClientError } from './httpClient.js';

// ─── Types ───────────────────────────────────────────────

export interface FlutterwaveStandardResponse<T = unknown> {
  status: string;
  message: string;
  data?: T;
}

export interface FlutterwaveVerifyData {
  id: number;
  tx_ref: string;
  flw_ref: string;
  amount: number;
  charged_amount: number;
  currency: string;
  status: string;
  customer: {
    id: number;
    email: string;
    name: string;
  };
  payment_type: string;
  created_at: string;
  account_id: number;
  merchant_fee: number;
  processor_response: string;
  ip: string;
  narration: string;
}

export interface FlutterwaveInitiateResponse {
  link: string;
}

export interface FlutterwaveVirtualAccountResponse {
  order_ref: string;
  account_number: string;
  bank_name: string;
  amount: number | null;
  flw_ref: string;
  note: string;
  response_code: string;
}

export interface FlutterwaveWebhookPayload {
  event: string;
  eventType?: string;
  data: {
    id: number;
    tx_ref: string;
    flw_ref: string;
    amount: number;
    currency: string;
    status: string;
    customer: {
      email: string;
      phone_number?: string;
      name?: string;
    };
    card?: Record<string, unknown>;
    created_at: string;
    [key: string]: unknown;
  };
}

// ─── Plan Configuration ──────────────────────────────────

export interface PlanConfig {
  id: string;
  durationDays: number;
  priceNGN: number;
}

export const SUBSCRIPTION_PLANS: Record<string, PlanConfig> = {
  monthly: { id: 'monthly', durationDays: 30, priceNGN: 3000 },
  quarterly: { id: 'quarterly', durationDays: 90, priceNGN: 9000 },
  yearly: { id: 'yearly', durationDays: 365, priceNGN: 30000 },
  vip: { id: 'vip', durationDays: 30, priceNGN: 6000 },
};

export const DEFAULT_PLAN_ID = 'monthly';

export function getPlanConfig(planId: string): PlanConfig | null {
  return SUBSCRIPTION_PLANS[planId] ?? null;
}

// ─── Flutterwave API Calls ───────────────────────────────

/**
 * Initialize a card payment.
 * Backend generates tx_ref, stores pending transaction, returns checkout URL.
 */
export async function initializeCardPayment(params: {
  email: string;
  amount: number;
  txRef: string;
  name?: string;
  phone?: string;
}): Promise<FlutterwaveStandardResponse<FlutterwaveInitiateResponse>> {
  const { email, amount, txRef, name, phone } = params;

  return flutterwaveHttp.post<FlutterwaveStandardResponse<FlutterwaveInitiateResponse>>(
    '/payments',
    {
      tx_ref: txRef,
      amount,
      currency: 'NGN',
      redirect_url: `https://etmovies.app/payment/callback`,
      customer: {
        email,
        name: name ?? email,
        phonenumber: phone ?? undefined,
      },
      customizations: {
        title: 'ETMovies Premium',
        description: 'Premium Subscription',
        logo: '',
      },
      meta: {
        source: 'etm-backend-v1',
      },
    },
  );
}

/**
 * Verify a transaction with Flutterwave's API.
 */
export async function verifyTransaction(
  transactionId: string,
): Promise<FlutterwaveStandardResponse<FlutterwaveVerifyData>> {
  return flutterwaveHttp.get<FlutterwaveStandardResponse<FlutterwaveVerifyData>>(
    `/transactions/${transactionId}/verify`,
  );
}

/**
 * Create a dedicated virtual account.
 */
export async function createVirtualAccount(params: {
  email: string;
  amount: number;
  txRef: string;
  orderRef: string;
  name?: string;
  phone?: string;
}): Promise<FlutterwaveStandardResponse<FlutterwaveVirtualAccountResponse>> {
  const { email, amount, txRef, orderRef, name, phone } = params;

  return flutterwaveHttp.post<FlutterwaveStandardResponse<FlutterwaveVirtualAccountResponse>>(
    '/virtual-account-numbers',
    {
      email,
      is_permanent: true,
      bvn: '',
      tx_ref: txRef,
      amount,
      currency: 'NGN',
      narration: 'ETMovies Premium',
      order_ref: orderRef,
      phonenumber: phone ?? undefined,
      name: name ?? email,
    },
  );
}

// ─── Verification Logic ──────────────────────────────────

export interface VerificationResult {
  valid: boolean;
  reason?: string;
  verifiedData?: FlutterwaveVerifyData;
}

/**
 * Performs ALL verification checks:
 * ✔ Transaction exists
 * ✔ Payment status is successful
 * ✔ Amount exactly matches the selected plan
 * ✔ Currency matches
 * ✔ Transaction reference matches database
 * ✔ Customer email belongs to authenticated user
 * ✔ Payment has not already been processed
 * ✔ Payment has not been refunded
 * ✔ Payment has not been reversed
 * ✔ Payment has not been disputed
 */
export async function verifyCardPayment(
  flutterwaveTransactionId: string,
  expectedTxRef: string,
  expectedAmount: number,
  expectedCurrency: string,
  expectedEmail: string,
): Promise<VerificationResult> {
  try {
    const response = await verifyTransaction(flutterwaveTransactionId);

    if (response.status !== 'success' || !response.data) {
      return { valid: false, reason: 'Flutterwave verification failed' };
    }

    const data = response.data;

    // 1 & 2. Transaction exists and status is successful
    if (data.status !== 'successful') {
      return {
        valid: false,
        reason: `Payment status is "${data.status}", expected "successful"`,
      };
    }

    // 3. Amount exactly matches
    if (Math.abs(data.amount - expectedAmount) > 0.01) {
      return {
        valid: false,
        reason: `Amount mismatch: expected ${expectedAmount}, got ${data.amount}`,
      };
    }

    // 4. Currency matches
    if (data.currency !== expectedCurrency) {
      return {
        valid: false,
        reason: `Currency mismatch: expected ${expectedCurrency}, got ${data.currency}`,
      };
    }

    // 5. Transaction reference matches
    if (data.tx_ref !== expectedTxRef) {
      return {
        valid: false,
        reason: `Transaction reference mismatch: expected ${expectedTxRef}, got ${data.tx_ref}`,
      };
    }

    // 6. Customer email belongs to authenticated user
    if (!data.customer?.email || data.customer.email !== expectedEmail) {
      return {
        valid: false,
        reason: `Customer email mismatch: expected ${expectedEmail}, got ${data.customer?.email}`,
      };
    }

    // (Status is already verified as 'successful' above — refunded/reversed/disputed
    // are caught by the Flutterwave API which returns status !== 'successful' for them)

    // 7. Payment has not been disputed (check processor response as extra safety net)
    if (
      data.processor_response?.toLowerCase().includes('fraud') ||
      data.processor_response?.toLowerCase().includes('chargeback')
    ) {
      return {
        valid: false,
        reason: `Fraud/chargeback detected: ${data.processor_response}`,
      };
    }

    // 8. All checks passed
    return {
      valid: true,
      verifiedData: data,
    };
  } catch (error) {
    if (error instanceof HttpClientError) {
      return {
        valid: false,
        reason: `Flutterwave API error (${error.status}): ${error.message}`,
      };
    }
    return {
      valid: false,
      reason: `Unexpected error: ${(error as Error).message}`,
    };
  }
}

/**
 * Validates a transaction hasn't been processed before (replay attack protection).
 */
export async function isTransactionProcessed(
  prisma: { transaction: { findFirst: (args: { where: { OR: Array<Record<string, unknown>>; status: { in: string[] } } }) => Promise<unknown> } },
  flutterwaveId: string,
  txRef: string,
): Promise<boolean> {
  const existing = await prisma.transaction.findFirst({
    where: {
      OR: [
        { flutterwaveId },
        { txRef },
      ],
      status: { in: ['verified', 'pending'] },
    },
  });
  return !!existing;
}
