/// <reference types="jest" />
export {};

const mockPrisma = { $executeRawUnsafe: jest.fn(), $queryRaw: jest.fn(), $queryRawUnsafe: jest.fn() };
jest.mock("@/lib/server/prisma", () => ({ prisma: mockPrisma }));

beforeEach(() => {
  jest.resetModules();
  jest.clearAllMocks();
});

test("concurrent requests wait for rate-limit table initialization", async () => {
  const { rateLimit } = await import("@/lib/server/rateLimit");
  // The table is not there yet: the catalogue check finds nothing.
  mockPrisma.$queryRawUnsafe.mockResolvedValue([]);
  let finishSetup: (() => void) | undefined;
  mockPrisma.$executeRawUnsafe.mockImplementationOnce(() => new Promise<void>((resolve) => { finishSetup = resolve; }));
  mockPrisma.$executeRawUnsafe.mockResolvedValue(0);
  mockPrisma.$queryRaw.mockResolvedValue([{ count: 1, reset_at: new Date(Date.now() + 60_000) }]);
  const first = rateLimit("first", 5, 60_000);
  const second = rateLimit("second", 5, 60_000);
  try {
    for (let i = 0; i < 5; i++) await Promise.resolve();
    expect(mockPrisma.$queryRaw).not.toHaveBeenCalled();
  } finally {
    finishSetup?.();
    await Promise.all([first, second]);
  }
  expect(mockPrisma.$executeRawUnsafe).toHaveBeenCalled();
});

test("a table that already exists, with row-level security, costs no DDL", async () => {
  const { rateLimit } = await import("@/lib/server/rateLimit");
  mockPrisma.$queryRawUnsafe.mockResolvedValue([{ ok: 1 }]);
  mockPrisma.$queryRaw.mockResolvedValue([{ count: 1, reset_at: new Date(Date.now() + 60_000) }]);
  expect(await rateLimit("k", 5, 60_000)).toEqual({ ok: true });
  expect(mockPrisma.$executeRawUnsafe).not.toHaveBeenCalled();
});
