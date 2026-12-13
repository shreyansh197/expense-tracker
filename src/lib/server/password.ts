import { hash, verify } from "@node-rs/bcrypt";

/**
 * Passwords are bcrypt at cost 12.
 *
 * Native bcrypt (Rust, on libuv's thread pool) rather than bcryptjs. Same
 * algorithm, same hash format — every hash bcryptjs ever wrote verifies here
 * unchanged — but bcryptjs ran the 4,096 rounds in JavaScript on the one
 * thread that serves every request: under load each sign-in froze its
 * server instance for a quarter of a second, and ten at once held up every
 * sync request behind them for seconds. Measured: 3 sign-ins a second
 * before, and nothing else moving while they ran.
 */
const SALT_ROUNDS = 12;

export async function hashPassword(password: string): Promise<string> {
  return hash(password, SALT_ROUNDS);
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  try {
    return await verify(password, stored);
  } catch {
    // A malformed stored hash is a failed check, not a crash.
    return false;
  }
}

// Hashed once per process at the same cost factor as real password hashes.
let timingEqualizerHash: Promise<string> | undefined;

/**
 * Spend the same bcrypt time as a real password check. Call this when the account
 * does not exist so response time cannot be used to tell which emails are registered.
 */
export async function spendPasswordCheckTime(password: string): Promise<void> {
  if (!timingEqualizerHash) timingEqualizerHash = hash("timing-equalizer", SALT_ROUNDS);
  await verify(password, await timingEqualizerHash);
}
