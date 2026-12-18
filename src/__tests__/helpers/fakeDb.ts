/**
 * A small in-memory stand-in for the parts of the Prisma client the sync and
 * session routes use. Rows are plain objects; every call is counted so tests
 * can report how many database round trips a request costs.
 */
type Row = Record<string, unknown>;

export const TEST_JWT_SECRET = "audit-only-test-secret-not-a-real-key-0123456789";

function matches(row: Row, where: Row | undefined): boolean {
  if (!where) return true;
  for (const [k, cond] of Object.entries(where)) {
    const v = row[k];
    if (cond && typeof cond === "object" && !(cond instanceof Date)) {
      const c = cond as Record<string, unknown>;
      if ("in" in c && !(c.in as unknown[]).includes(v)) return false;
      if ("gt" in c && !((v as Date) > (c.gt as Date))) return false;
      if ("not" in c && v === c.not) return false;
      continue;
    }
    if (cond === null ? v != null : v !== cond) return false;
  }
  return true;
}

function applyData(row: Row, data: Row) {
  for (const [k, val] of Object.entries(data)) {
    if (val === undefined) continue;
    if (val && typeof val === "object" && "increment" in (val as Row)) {
      row[k] = ((row[k] as number) ?? 0) + ((val as Row).increment as number);
    } else row[k] = val;
  }
  row.updatedAt = new Date();
}

export function makeFakePrisma() {
  const calls = { count: 0, byOp: {} as Record<string, number> };
  const tick = (op: string) => {
    calls.count++;
    calls.byOp[op] = (calls.byOp[op] ?? 0) + 1;
  };
  const tables: Record<string, Row[]> = {
    session: [],
    membership: [],
    expense: [],
    businessLedger: [],
    businessPayment: [],
    workspaceSettings: [],
    pushSubscription: [],
    device: [],
    verificationToken: [],
  };
  const model = (name: string) => ({
    findMany: async (args: { where?: Row; take?: number } = {}) => {
      tick(`${name}.findMany`);
      const out = tables[name].filter((r) => matches(r, args.where));
      return args.take ? out.slice(0, args.take) : out;
    },
    findFirst: async (args: { where?: Row } = {}) => {
      tick(`${name}.findFirst`);
      return tables[name].find((r) => matches(r, args.where)) ?? null;
    },
    findUnique: async (args: { where: Row }) => {
      tick(`${name}.findUnique`);
      const w = args.where;
      if ("userId_workspaceId" in w) {
        const k = w.userId_workspaceId as Row;
        return tables[name].find((r) => r.userId === k.userId && r.workspaceId === k.workspaceId) ?? null;
      }
      return tables[name].find((r) => matches(r, w)) ?? null;
    },
    update: async (args: { where: Row; data: Row }) => {
      tick(`${name}.update`);
      const row = tables[name].find((r) => matches(r, args.where));
      if (!row) throw Object.assign(new Error("Record not found"), { code: "P2025" });
      applyData(row, args.data);
      return row;
    },
    updateMany: async (args: { where: Row; data: Row }) => {
      tick(`${name}.updateMany`);
      const rows = tables[name].filter((r) => matches(r, args.where));
      rows.forEach((r) => applyData(r, args.data));
      return { count: rows.length };
    },
    create: async (args: { data: Row }) => {
      tick(`${name}.create`);
      const row: Row = { id: args.data.id ?? crypto.randomUUID(), createdAt: new Date(), updatedAt: new Date(), ...args.data };
      if (tables[name].some((r) => r.id === row.id)) throw new Error("Unique constraint failed on the fields: (`id`)");
      tables[name].push(row);
      return row;
    },
    upsert: async (args: { where: Row; create: Row; update: Row }) => {
      tick(`${name}.upsert`);
      const row = tables[name].find((r) => matches(r, args.where));
      if (row) {
        applyData(row, args.update);
        return row;
      }
      const created: Row = { id: crypto.randomUUID(), updatedAt: new Date(), ...args.create };
      tables[name].push(created);
      return created;
    },
    deleteMany: async (args: { where: Row }) => {
      tick(`${name}.deleteMany`);
      const before = tables[name].length;
      tables[name] = tables[name].filter((r) => !matches(r, args.where));
      return { count: before - tables[name].length };
    },
    count: async (args: { where?: Row } = {}) => {
      tick(`${name}.count`);
      return tables[name].filter((r) => matches(r, args.where)).length;
    },
  });
  const prisma = {
    session: model("session"),
    membership: model("membership"),
    expense: model("expense"),
    businessLedger: model("businessLedger"),
    businessPayment: model("businessPayment"),
    workspaceSettings: model("workspaceSettings"),
    pushSubscription: model("pushSubscription"),
    device: model("device"),
    verificationToken: model("verificationToken"),
    $queryRawUnsafe: async () => {
      tick("$queryRawUnsafe");
      return [];
    },
    $executeRawUnsafe: async () => {
      tick("$executeRawUnsafe");
      return 0;
    },
    // Tagged-template raw: make the rate limiter fall back to its in-memory path.
    $queryRaw: async () => {
      tick("$queryRaw");
      throw new Error("no database in the audit sandbox");
    },
    $transaction: async (fn: (tx: unknown) => unknown) => fn(prisma),
  };
  return { prisma, tables, calls };
}
