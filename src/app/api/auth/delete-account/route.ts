import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/server/prisma";
import { requireAuth, jsonError , getClientIp} from "@/lib/server/guards";
import { audit } from "@/lib/server/audit";
import { hashIp } from "@/lib/server/tokens";
import { eraseAccountResidue } from "@/lib/server/accountErasure";
import { clearRefreshTokenCookie } from "@/lib/server/cookies";

export async function DELETE(req: NextRequest) {
  const auth = await requireAuth(req);
  if (!auth) return jsonError("Unauthorized", 401);

  const ipHash = hashIp(
    getClientIp(req),
  );

  // Audit before deletion (user row will be cascade-deleted)
  await audit({
    userId: auth.userId,
    entityType: "user",
    entityId: auth.userId,
    action: "user.delete_account",
    ipHash,
  });

  // Hard-delete. Prisma cascades remove workspaces, expenses, ledgers,
  // payments, sessions, devices, memberships, passkeys, invites, device
  // links, sync cursors and settings. Push subscriptions and their
  // notification texts, the user id inside the security log and the
  // rate-limit counters are not reached by a cascade, so they are cleared in
  // the same transaction.
  await prisma.$transaction(async (tx) => {
    await eraseAccountResidue(tx as never, auth.userId);
    await tx.user.delete({ where: { id: auth.userId } });
  });

  const res = NextResponse.json({ ok: true });
  clearRefreshTokenCookie(res);
  return res;
}
