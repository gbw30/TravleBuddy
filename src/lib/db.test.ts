import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  disconnect: vi.fn(),
  prismaClient: vi.fn(function PrismaClientMock() {
    return {
      $disconnect: mocks.disconnect,
      trip: {
        findFirst: vi.fn(),
      },
    };
  }),
}));

const adapter = vi.hoisted(() => ({
  PrismaPg: vi.fn(function PrismaPgMock() {
    return {};
  }),
}));
vi.mock("@prisma/adapter-pg", () => adapter);

vi.mock("@/generated/prisma/client", () => ({
  PrismaClient: mocks.prismaClient,
}));

vi.mock("@/lib/env", () => ({
  getDatabaseEnv: () => ({
    DATABASE_URL: "postgresql://example.invalid/database",
  }),
}));

describe("database client initialization", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.clearAllMocks();
  });

  it("does not validate runtime environment while importing the db module", async () => {
    vi.resetModules();
    vi.unstubAllEnvs();

    await expect(import("./db")).resolves.toHaveProperty("db");
  });

  it("reuses one lazy client in production and disconnects it once", async () => {
    vi.resetModules();
    vi.stubEnv("NODE_ENV", "production");
    const { disconnectDb, getDb } = await import("./db");

    const first = getDb();
    const second = getDb();

    expect(first).toBe(second);
    expect(mocks.prismaClient).toHaveBeenCalledOnce();

    await disconnectDb();
    expect(mocks.disconnect).toHaveBeenCalledOnce();
  });

  it("gives up on a connection or a query that hangs, with client-side pool options only", async () => {
    vi.resetModules();
    const { getDb, disconnectDb } = await import("./db");
    getDb();
    // No startup parameter such as statement_timeout: a pooled host may refuse it.
    expect(adapter.PrismaPg).toHaveBeenCalledWith({
      connectionString: "postgresql://example.invalid/database",
      connectionTimeoutMillis: 10_000,
      query_timeout: 25_000,
      keepAlive: true,
    });
    await disconnectDb();
  });
});
