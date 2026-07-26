import { defineSecret } from 'firebase-functions/params';

export const flutterwaveSecretKey = defineSecret('FLUTTERWAVE_SECRET_KEY');

export interface FlutterwaveVerifyResponse {
  status: string;
  message: string;
  data?: {
    id: number;
    tx_ref: string;
    flw_ref: string;
    amount: number;
    currency: string;
    status: string;
    customer: { email: string };
  };
}
export async function verifyFlutterwaveTransaction(
  transactionId: string,
): Promise<FlutterwaveVerifyResponse> {
  const response = await fetch(
    `https://api.flutterwave.com/v3/transactions/${transactionId}/verify`,
    {
      headers: {
        Authorization: `Bearer ${flutterwaveSecretKey.value()}`,
      },
    },
  );

  if (!response.ok) {
    throw new Error(`Flutterwave verify request failed with status ${response.status}`);
  }

  return (await response.json()) as FlutterwaveVerifyResponse;
}
