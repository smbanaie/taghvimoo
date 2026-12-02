// packages/api-client/src/token-manager.ts
// Single-flight token manager for rotating JWT refresh tokens.
// Deduplicates concurrent refresh() calls so parallel 401 responses never trigger
// refresh-token reuse detection on the server.
import type { AuthTokens } from './types';

export interface TokenStorage {
  getTokens(): Promise<AuthTokens | null> | AuthTokens | null;
  setTokens(tokens: AuthTokens): Promise<void> | void;
  clearTokens(): Promise<void> | void;
}

/**
 * Default in-memory token storage (never writes secrets to browser localStorage/sessionStorage).
 * React Native callers can inject an adapter backed by expo-secure-store / react-native-keychain.
 */
export class MemoryTokenStorage implements TokenStorage {
  private current: AuthTokens | null = null;

  constructor(initialTokens?: AuthTokens | null) {
    this.current = initialTokens ?? null;
  }

  getTokens(): AuthTokens | null {
    return this.current;
  }

  setTokens(tokens: AuthTokens): void {
    this.current = { ...tokens };
  }

  clearTokens(): void {
    this.current = null;
  }
}

export class SingleFlightTokenManager {
  private readonly storage: TokenStorage;
  private inflightRefresh: Promise<AuthTokens | null> | null = null;

  constructor(storage?: TokenStorage) {
    this.storage = storage ?? new MemoryTokenStorage();
  }

  async getAccessToken(): Promise<string | null> {
    const tokens = await this.storage.getTokens();
    return tokens?.accessToken ?? null;
  }

  async getTokens(): Promise<AuthTokens | null> {
    return this.storage.getTokens();
  }

  async setTokens(tokens: AuthTokens): Promise<void> {
    await this.storage.setTokens(tokens);
  }

  async clearTokens(): Promise<void> {
    await this.storage.clearTokens();
  }

  /**
   * Executes `refreshFn` with the stored refreshToken under a single-flight lock.
   * Multiple simultaneous callers share the same in-flight Promise and rotated token pair.
   */
  async refreshSingleFlight(
    refreshFn: (refreshToken: string) => Promise<AuthTokens>,
  ): Promise<AuthTokens | null> {
    if (this.inflightRefresh) {
      return this.inflightRefresh;
    }

    this.inflightRefresh = (async () => {
      try {
        const current = await this.storage.getTokens();
        if (!current?.refreshToken) {
          return null;
        }
        const nextTokens = await refreshFn(current.refreshToken);
        await this.storage.setTokens(nextTokens);
        return nextTokens;
      } catch (err) {
        await this.storage.clearTokens();
        throw err;
      } finally {
        this.inflightRefresh = null;
      }
    })();

    return this.inflightRefresh;
  }
}
