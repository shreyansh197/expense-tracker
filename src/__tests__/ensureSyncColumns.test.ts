/// <reference types="jest" />
export {};

const mockPrisma = { $executeRawUnsafe: jest.fn(), $queryRawUnsafe: jest.fn() };
jest.mock("@/lib/server/prisma", () => ({ prisma: mockPrisma }));

beforeEach(() => {
  jest.resetModules();
  jest.clearAllMocks();
});

test("a current schema costs one catalogue read and no DDL (no table locks on cold start)", async () => {
  const { ensureSyncColumns } = await import("@/lib/server/ensureSyncColumns");
  mockPrisma.$queryRawUnsafe.mockResolvedValue([{ ok: 1 }]);
  await ensureSyncColumns();
  await ensureSyncColumns();
  expect(mockPrisma.$queryRawUnsafe).toHaveBeenCalledTimes(1);
  expect(mockPrisma.$executeRawUnsafe).not.toHaveBeenCalled();
});

test("an older schema is brought up to date, including the new tables with row-level security", async () => {
  const { ensureSyncColumns } = await import("@/lib/server/ensureSyncColumns");
  mockPrisma.$queryRawUnsafe.mockResolvedValue([]);
  mockPrisma.$executeRawUnsafe.mockResolvedValue(0);
  await ensureSyncColumns();
  const ddl = String(mockPrisma.$executeRawUnsafe.mock.calls[0][0]);
  expect(ddl).toContain("ADD COLUMN IF NOT EXISTS wishlist");
  expect(ddl).toContain("CREATE TABLE IF NOT EXISTS session_rotations");
  expect(ddl).toContain("ALTER TABLE session_rotations ENABLE ROW LEVEL SECURITY");
  expect(ddl).toContain("ALTER TABLE processed_idempotency_keys ENABLE ROW LEVEL SECURITY");
});
