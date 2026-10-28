// src/lib/sms/kavenegar.ts
// Kavenegar SMS provider adapter (https://kavenegar.com)
// Docs: https://kavenegar.com/docs/rest.html
import { SmsProvider, SmsConfig } from './provider';

export class KavenegarProvider implements SmsProvider {
  name = 'kavenegar';
  private apiKey: string;
  private lineNumber?: string;

  constructor(config: SmsConfig) {
    this.apiKey = config.apiKey;
    this.lineNumber = config.lineNumber;
  }

  async sendOtp(input: {
    phoneNumber: string;
    code: string;
  }): Promise<{ providerMessageId?: string; error?: string }> {
    const { phoneNumber, code } = input;
    const message = `کد تایید شما: ${code}`;

    return this.sendMessage({
      phoneNumber,
      template: 'otp',
      variables: { code },
    });
  }

  async sendMessage(input: {
    phoneNumber: string;
    template: string;
    variables: Record<string, string>;
  }): Promise<{ providerMessageId?: string; error?: string }> {
    const { phoneNumber, variables } = input;

    // Build message from template variables
    let message = '';
    if (variables.code) {
      message = `کد تایید شما: ${variables.code}`;
    } else {
      message = Object.values(variables).join(' ');
    }

    try {
      const response = await fetch(
        `https://api.kavenegar.com/v1/${this.apiKey}/sms/send.json`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            receptor: phoneNumber,
            message,
            ...(this.lineNumber ? { liner: this.lineNumber } : {}),
          }),
        },
      );

      const data = await response.json();

      if (!response.ok || data.return?.status?.code !== 200) {
        return {
          ok: false,
          error: data.return?.status?.message || `HTTP ${response.status}`,
        };
      }

      const entries = data.entries ?? [];
      return {
        ok: true,
        providerMessageId: entries[0]?.messageid,
      };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Unknown error',
      };
    }
  }
}
