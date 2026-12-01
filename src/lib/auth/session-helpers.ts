// src/lib/auth/session-helpers.ts
// Shared helpers for checking whether PostgreSQL is configured and reachable.
import net from 'node:net';

const globalForDbProbe = globalThis as unknown as {
  __ttDbReady?: boolean;
  __ttDbProbePromise?: Promise<boolean>;
};

function testTcpConnect(
  host: string,
  port: number,
  timeoutMs = 400,
): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = net.connect({ host, port });
    const timer = setTimeout(() => {
      socket.destroy();
      resolve(false);
    }, timeoutMs);

    socket.once('connect', () => {
      clearTimeout(timer);
      socket.destroy();
      resolve(true);
    });
    socket.once('error', () => {
      clearTimeout(timer);
      socket.destroy();
      resolve(false);
    });
  });
}

export function hasDatabase(): boolean {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) return false;
  if (globalForDbProbe.__ttDbReady === false) return false;
  return true;
}

export async function isDatabaseReady(): Promise<boolean> {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) {
    globalForDbProbe.__ttDbReady = false;
    return false;
  }
  if (globalForDbProbe.__ttDbReady !== undefined) {
    return globalForDbProbe.__ttDbReady;
  }
  if (globalForDbProbe.__ttDbProbePromise) {
    return globalForDbProbe.__ttDbProbePromise;
  }

  globalForDbProbe.__ttDbProbePromise = (async () => {
    try {
      const parsed = new URL(url);
      const host = parsed.hostname;
      const port = parsed.port ? parseInt(parsed.port, 10) : 5432;
      if (!host) {
        globalForDbProbe.__ttDbReady = false;
        return false;
      }
      const reachable = await testTcpConnect(host, port);
      if (!reachable) {
        console.warn('[db] DATABASE_URL unreachable — falling back to in-memory store');
      }
      globalForDbProbe.__ttDbReady = reachable;
      return reachable;
    } catch {
      globalForDbProbe.__ttDbReady = false;
      return false;
    }
  })();

  return globalForDbProbe.__ttDbProbePromise;
}
