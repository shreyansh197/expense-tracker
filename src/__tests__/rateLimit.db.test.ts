/// <reference types="jest" />

const mockPrisma = { $executeRawUnsafe: jest.fn(), $queryRaw: jest.fn() };
jest.mock("@/lib/server/prisma", () => ({ prisma: mockPrisma }));

import { rateLimit } from "@/lib/server/rateLimit";

test("concurrent requests wait for rate-limit table initialization", async () => {
  let finishSetup!: () => void;
  mockPrisma.$executeRawUnsafe.mockImplementationOnce(() => new Promise<void>((resolve) => { finishSetup = resolve; }));
  mockPrisma.$executeRawUnsafe.mockResolvedValue(0);
  mockPrisma.$queryRaw.mockResolvedValue([{ count: 1, reset_at: new Date(Date.now() + 60_000) }]);
  const first = rateLimit("first", 5, 60_000);
  const second = rateLimit("second", 5, 60_000);
  try {
    await Promise.resolve();
    await Promise.resolve();
    expect(mockPrisma.$queryRaw).not.toHaveBeenCalled();
  } finally {
    finishSetup();
    await Promise.all([first, second]);
  }
});
