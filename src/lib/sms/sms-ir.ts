// src/lib/sms/sms-ir.ts
// SMS.ir provider adapter (https://sms.ir)
// Docs: https://sms.ir/docs
import { SmsProvider, SmsConfig } from './provider';

export class SmsIrProvider implements SmsProvider {
  name = 'sms_ir';
  private apiKey: string;
  private from?: string;

  constructor(config: SmsConfig) {
    this.apiKey = config.apiKey;
    this.from = config.from;
  }

  async sendOtp(input: {
    phoneNumber: string;
    code: string;
  }): Promise<{ providerMessageId?: string; error?: string }> {
    const { phoneNumber, code } = input;

    // SMS.ir uses a template-based system; code is sent as a parameter
    try {
      const response = await fetch('https://api.sms.ir/v1/send/verify', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': this.apiKey,
        },
        body: JSON.stringify({
          mobile: phoneNumber,
          templateId: 100000, // default OTP template ID; should be configurable
          parameters: [
            { name: 'Code', value: code },
          ],
        }),
      });

      const data = await response.json();

      if (!response.ok || data.status !== 1) {
        return {
          ok: false,
          error: data.message || `HTTP ${response.status}`,
        };
      }

      return {
        ok: true,
        providerMessageId: data.messageId,
      };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Unknown error',
      };
    }
  }

  async sendMessage(input: {
    phoneNumber: string;
    template: string;
    variables: Record<string, string>;
  }): Promise<{ providerMessageId?: string; error?: string }> {
    const { phoneNumber, variables } = input;

    try {
      const response = await fetch('https://api.sms.ir/v1/send/verify', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': this.apiKey,
        },
        body: JSON.stringify({
          mobile: phoneNumber,
          templateId: parseInt(variables.templateId || '100000'),
          parameters: Object.entries(variables).map(([name, value]) => ({
            name,
            value,
          })),
        }),
      });

      const data = await response.json();

      if (!response.ok || data.status !== 1) {
        return {
          ok: false,
          error: data.message || `HTTP ${response.status}`,
        };
      }

      return {
        ok: true,
        providerMessageId: data.messageId,
      };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Unknown error',
      };
    }
  }
}
