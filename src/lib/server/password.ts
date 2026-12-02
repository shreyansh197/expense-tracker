import bcrypt from "bcryptjs";

const SALT_ROUNDS = 12;

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, SALT_ROUNDS);
}

export async function verifyPassword(
  password: string,
  hash: string,
): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

// Hashed once per process at the same cost factor as real password hashes.
let timingEqualizerHash: Promise<string> | undefined;

/**
 * Spend the same bcrypt time as a real password check. Call this when the account
 * does not exist so response time cannot be used to tell which emails are registered.
 */
export async function spendPasswordCheckTime(password: string): Promise<void> {
  if (!timingEqualizerHash) timingEqualizerHash = bcrypt.hash("timing-equalizer", SALT_ROUNDS);
  await bcrypt.compare(password, await timingEqualizerHash);
}
