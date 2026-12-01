// src/lib/prisma.ts
// Prisma client singleton for Next.js (prevents multiple instances in dev)
import { PrismaClient } from '@prisma/client';
import type { Prisma } from '@prisma/client';

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

function createPrismaClient(): PrismaClient {
  if (globalForPrisma.prisma) {
    return globalForPrisma.prisma;
  }

  try {
    // Query logging is opt-in: writing every statement to the dev console makes
    // `next dev` several times slower and destabilises the E2E suite.
    const logLevels: Prisma.LogLevel[] =
      process.env.NODE_ENV === 'development' && process.env.PRISMA_LOG_QUERY === '1'
        ? ['query', 'error']
        : ['error'];
    const client = new PrismaClient({ log: logLevels });
    if (process.env.NODE_ENV !== 'production') {
      globalForPrisma.prisma = client;
    }
    return client;
  } catch {
    console.warn('[AI Studio] Database not connected — using mock');
    const noOp = {
      findMany: async () => [],
      findFirst: async () => null,
      findUnique: async () => null,
      count: async () => 0,
      create: async (d?: { data?: unknown }) => d?.data ?? {},
      update: async (d?: { data?: unknown }) => d?.data ?? {},
      upsert: async (d?: { create?: unknown }) => d?.create ?? {},
      delete: async () => ({}),
      deleteMany: async () => ({ count: 0 }),
    };
    return new Proxy({} as PrismaClient, {
      get: () => noOp,
    });
  }
}

export const prisma = createPrismaClient();
