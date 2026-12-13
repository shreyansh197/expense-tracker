import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

/**
 * Database connections per server instance.
 *
 * On Vercel every function instance is its own pool, and every pool's
 * connections are clients of Supabase's pooler, which caps clients by
 * compute size (200 on Nano/Micro). pg's default of 10 per pool meant the
 * 21st warm instance was refused ("Max client connections reached") while
 * the database itself sat mostly idle. Five is plenty for one instance —
 * a request holds a connection for a few milliseconds — and lets twice as
 * many instances fit. Idle ones give their connections back after 10 s.
 */
const POOL_MAX = Math.max(1, Number.parseInt(process.env.DB_POOL_MAX ?? "", 10) || 5);

function createPrismaClient() {
  const adapter = new PrismaPg({
    connectionString: process.env.DATABASE_URL!,
    max: POOL_MAX,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 10_000,
  });
  return new PrismaClient({
    adapter,
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });
}

export const prisma = globalForPrisma.prisma ?? createPrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
