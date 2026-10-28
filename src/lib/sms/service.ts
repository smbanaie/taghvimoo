// src/lib/sms/service.ts
// Singleton SMS service factory. Reads provider config from env vars.
import { SmsAdapter, SmsConfig } from './provider';
import { KavenegarProvider } from './kavenegar';
import { SmsIrProvider } from './sms-ir';

let smsAdapter: SmsAdapter | null = null;

export function getSmsAdapter(): SmsAdapter {
  if (smsAdapter) return smsAdapter;

  const provider = (process.env.SMS_PROVIDER || 'kavenegar') as
    | 'kavenegar'
    | 'sms_ir';

  const config: SmsConfig = {
    provider,
    apiKey:
      provider === 'kavenegar'
        ? process.env.KAVENEGAR_API_KEY || ''
        : process.env.SMS_IR_API_KEY || '',
    lineNumber: process.env.KAVENEGAR_LINE_NUMBER,
    from: process.env.SMS_IR_FROM,
  };

  if (!config.apiKey) {
    throw new Error(`SMS API key not configured for provider: ${provider}`);
  }

  smsAdapter = new SmsAdapter(config);
  return smsAdapter;
}

export function createProviderFromConfig(config: SmsConfig): SmsAdapter {
  return new SmsAdapter(config);
}
