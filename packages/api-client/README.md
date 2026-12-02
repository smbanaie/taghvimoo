# `@time-table/api-client`

Shared typed TypeScript SDK for **time-table.ir** (React Native mobile clients, bots, and server integrations).

## Key Features
- Full TypeScript request/response types covering OTP auth, rotating refresh tokens, marketplace discovery, multi-branch scheduling, payments, gym memberships, coupons, referrals, private notes, chat inbox, and notification preferences.
- Built-in **single-flight refresh-token rotation**: intercepts `401` responses, executes at most one `/api/v1/auth/refresh` call even across parallel requests, updates stored tokens, and transparently retries the request.
- Pluggable `TokenStorage` adapter (`MemoryTokenStorage` by default; pass a `SecureStore` / Keychain adapter in React Native).

## Usage

```ts
import { createTimeTableClient } from '@time-table/api-client';

const api = createTimeTableClient({
  baseUrl: 'https://time-table.ir',
  clientType: 'MOBILE',
  deviceInfo: 'iOS 18 / iPhone 15',
});

await api.auth.sendOtp({ phoneNumber: '09123456789' });
await api.auth.verifyOtp({ phoneNumber: '09123456789', code: '123456' });

const { user } = await api.auth.me();
const { businesses } = await api.marketplace.search({ city: 'تهران' });
```
