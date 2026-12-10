/// <reference types="jest" />
/**
 * The sync upload now reads every expense, ledger and payment a batch asks
 * about in one `findMany` per table, instead of a `findUnique` (or, for a
 * payment's ledger, a `findFirst`) per change. These tests were written
 * against the per-row calls and still describe each row that way; this
 * answers the batched read from those same per-row mocks, so each test
 * keeps saying what exists exactly as it did before.
 */
type Fn = jest.Mock;
interface Table {
  findUnique?: Fn;
  findFirst?: Fn;
  findMany?: Fn;
}

export function bridgeFindMany(
  db: { expense: Table; businessLedger: Table; businessPayment: Table },
  workspaceId: string,
): void {
  const per = (t: Table, withFirst: boolean) =>
    jest.fn(async ({ where }: { where: { id: { in: string[] } } }) => {
      const rows = await Promise.all(
        where.id.in.map(async (id) => {
          const unique = t.findUnique ? await t.findUnique({ where: { id } }) : null;
          if (unique) return { id, deletedAt: null, ...unique };
          // findFirst was always asked "this id, in this workspace".
          const first = withFirst && t.findFirst ? await t.findFirst({ where: { id, workspaceId } }) : null;
          return first ? { workspaceId, deletedAt: null, ...first, id } : null;
        }),
      );
      return rows.filter(Boolean);
    });
  db.expense.findMany = per(db.expense, false);
  db.businessLedger.findMany = per(db.businessLedger, true);
  db.businessPayment.findMany = per(db.businessPayment, false);
}
