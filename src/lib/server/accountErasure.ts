import { Prisma } from "@prisma/client";

/** The parts of the Prisma client this needs, so a transaction client works too. */
type Db = {
  workspace: { findMany: (args: { where: { ownerId: string }; select: { id: true } }) => Promise<{ id: string }[]> };
  pushSubscription: {
    findMany: (args: { where: object; select: { id: true } }) => Promise<{ id: string }[]>;
    deleteMany: (args: { where: object }) => Promise<unknown>;
  };
  pushDelivery: { deleteMany: (args: { where: object }) => Promise<unknown> };
  auditLog: { updateMany: (args: { where: object; data: object }) => Promise<unknown> };
  $executeRaw: (query: TemplateStringsArray | Prisma.Sql, ...values: unknown[]) => Promise<unknown>;
};

/**
 * Remove what the account's cascade does not reach, so that "deleted" means
 * deleted. Cascades remove the workspace data, sessions, devices and so on;
 * these tables have no foreign key to the user, so they are cleared here.
 * Run before the user row is deleted.
 */
export async function eraseAccountResidue(db: Db, userId: string): Promise<void> {
  const owned = await db.workspace.findMany({ where: { ownerId: userId }, select: { id: true } });
  const workspaceIds = owned.map((w) => w.id);

  // Push subscriptions (a device address and keys) and the notification texts
  // sent to them, which can hold amounts and wishlist names.
  const subs = await db.pushSubscription.findMany({
    where: { OR: [{ userId }, { workspaceId: { in: workspaceIds } }] },
    select: { id: true },
  });
  const subIds = subs.map((s) => s.id);
  if (subIds.length > 0) {
    await db.pushDelivery.deleteMany({ where: { subscriptionId: { in: subIds } } });
    await db.pushSubscription.deleteMany({ where: { id: { in: subIds } } });
  }

  // Security log: keep that something happened, drop who it happened to.
  await db.auditLog.updateMany({
    where: { OR: [{ userId }, { entityId: userId }] },
    data: { entityId: "deleted", meta: Prisma.DbNull },
  });

  // Rate-limit counters are keyed by user id.
  await db.$executeRaw`DELETE FROM rate_limits WHERE "key" LIKE ${"%" + userId + "%"}`;
}
