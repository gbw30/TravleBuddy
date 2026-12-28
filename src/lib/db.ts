import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { getDatabaseEnv } from "@/lib/env";

// Client-side limits only, so a hung connection or query fails instead of
// hanging a request. No startup parameter (such as statement_timeout): a
// pooled host may refuse one.
// The driver's 10 connections are counted on: the planning ledger keeps at most
// 5 changes open at once, so that their other reads always find one free.
const createPrismaClient = () =>
  new PrismaClient({
    adapter: new PrismaPg({
      connectionString: getDatabaseEnv().DATABASE_URL,
      connectionTimeoutMillis: 10_000,
      query_timeout: 25_000,
      keepAlive: true,
    }),
  });

type AppPrismaClient = ReturnType<typeof createPrismaClient>;

const globalForPrisma = globalThis as unknown as {
  prisma?: AppPrismaClient;
};

let processClient: AppPrismaClient | undefined;

export function getDb() {
  const client =
    globalForPrisma.prisma ?? processClient ?? createPrismaClient();

  processClient = client;
  globalForPrisma.prisma = client;

  return client;
}

export async function disconnectDb() {
  const client = globalForPrisma.prisma ?? processClient;
  if (!client) return;

  await client.$disconnect();
  processClient = undefined;
  delete globalForPrisma.prisma;
}

export const db = new Proxy({} as AppPrismaClient, {
  get(_target, property, receiver) {
    const client = getDb();
    const value = Reflect.get(client, property, receiver);

    return typeof value === "function" ? value.bind(client) : value;
  },
});
