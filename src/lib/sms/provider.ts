// src/lib/sms/provider.ts
// Provider-independent SMS adapter for Iranian gateways.
// The application does not depend on any specific provider's SDK.

export interface SmsProvider {
  name: string;
  sendOtp(input: {
    phoneNumber: string;
    code: string;
  }): Promise<{ providerMessageId?: string; error?: string }>;
  sendMessage(input: {
    phoneNumber: string;
    template: string;
    variables: Record<string, string>;
  }): Promise<{ providerMessageId?: string; error?: string }>;
}

export interface SmsConfig {
  provider: 'kavenegar' | 'sms_ir';
  apiKey: string;
  lineNumber?: string;
  from?: string;
}

export interface SmsSendResult {
  ok: boolean;
  providerMessageId?: string;
  error?: string;
}

export class SmsAdapter {
  private provider: SmsProvider;

  constructor(config: SmsConfig) {
    this.provider = createProvider(config);
  }

  async sendOtp(phoneNumber: string, code: string): Promise<SmsSendResult> {
    return this.provider.sendOtp({ phoneNumber, code });
  }

  async sendMessage(
    phoneNumber: string,
    template: string,
    variables: Record<string, string>,
  ): Promise<SmsSendResult> {
    return this.provider.sendMessage({ phoneNumber, template, variables });
  }
}

function createProvider(config: SmsConfig): SmsProvider {
  switch (config.provider) {
    case 'kavenegar':
      return new KavenegarProvider(config);
    case 'sms_ir':
      return new SmsIrProvider(config);
    default:
      throw new Error(`Unsupported SMS provider: ${config.provider}`);
  }
}
