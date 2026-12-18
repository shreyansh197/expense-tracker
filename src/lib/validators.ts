import { z } from "zod";
import { MAX_ENTRY_AMOUNT, MAX_REMARK_LENGTH } from "./entryLimits";

// ── Auth ─────────────────────────────────────────────────────

export const registerSchema = z.object({
  email: z.string().email("Enter a valid email address").max(255),
  password: z.string().min(8, "Password must be at least 8 characters").max(72),
  name: z.string().max(120).optional(),
});

export const loginSchema = z.object({
  email: z.string().email("Enter a valid email address").max(255),
  password: z.string().min(1, "Password is required").max(72),
});

export const totpVerifySchema = z.object({
  code: z.string().length(6).regex(/^\d{6}$/),
});

export const verify2FASchema = z.object({
  challengeToken: z.string().min(1),
  // A 6-digit authenticator code, or a 10-character recovery code (typed with
  // or without a space or dash).
  code: z.string().trim().min(6).max(16),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().max(72).optional(),
  newPassword: z.string().min(8, "Password must be at least 8 characters").max(72),
});

/** The app sends a 256 px JPEG data URL (about 20 KB); 200 KB is generous. */
const MAX_AVATAR_DATA_URL = 200_000;
const AVATAR_DATA_URL = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/;

/** An embedded jpeg/png/webp photo, or an https address. Nothing else (no javascript:, no svg). */
function isAcceptableAvatar(value: string): boolean {
  if (AVATAR_DATA_URL.test(value)) return true;
  if (value.length > 2048 || !value.startsWith("https://")) return false;
  try {
    new URL(value);
    return true;
  } catch {
    return false;
  }
}

export const profileUpdateSchema = z.object({
  name: z.string().max(120).optional(),
  avatarUrl: z.string().max(MAX_AVATAR_DATA_URL).refine(isAcceptableAvatar, "Unsupported profile photo").nullable().optional(),
});

export const refreshSchema = z.object({
  refreshToken: z.string().min(1),
});

// ── Forgot / Reset Password ───────────────────────────────────

export const forgotPasswordSchema = z.object({
  email: z.string().email("Enter a valid email address").max(255),
});

export const resetPasswordSchema = z.object({
  token: z.string().min(1, "Reset token is required"),
  newPassword: z.string().min(8, "Password must be at least 8 characters").max(72),
});

// ── Sync ─────────────────────────────────────────────────────

export const syncChangesSchema = z.object({
  workspaceId: z.string().uuid(),
  since: z.string().datetime().optional(),
});

// Per-table data schemas for sync mutations
// Maximum amount for any single financial entry (10 million)
const MAX_AMOUNT = MAX_ENTRY_AMOUNT;

const expenseMutationData = z.object({
  id: z.string().uuid().optional(),
  category: z.string().max(60).optional(),
  amount: z.number().min(0.01, "Amount must be at least 0.01").max(MAX_AMOUNT, `Amount cannot exceed ${MAX_AMOUNT.toLocaleString()}`).optional(),
  currency: z.string().max(3).nullable().optional(),
  day: z.number().int().min(1).max(31).optional(),
  month: z.number().int().min(1).max(12).optional(),
  year: z.number().int().min(2000).max(2100).optional(),
  remark: z.string().max(MAX_REMARK_LENGTH).nullable().optional(),
  isRecurring: z.boolean().optional(),
  recurringId: z.string().max(64).nullable().optional(),
  deletedAt: z.string().nullable().optional(),
}).refine((data) => {
  // Cross-field date validation: prevent impossible dates like Feb 31, Apr 31, etc.
  if (data.day !== undefined && data.month !== undefined && data.year !== undefined) {
    // new Date(year, month, 0) gives last day of the given 1-indexed month
    const maxDay = new Date(data.year, data.month, 0).getDate();
    return data.day <= maxDay;
  }
  return true;
}, { message: "Invalid date — day exceeds the number of days in this month", path: ["day"] });

// "HH:MM", 00:00–23:59 — matches the native <input type="time"> value format.
const HHMM_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

// NotificationPrefs. `.passthrough()` keeps older and newer clients
// compatible with fields this schema doesn't know about.
export const notificationPrefsSchema = z
  .object({
    enabled: z.boolean().optional(),
    eveningReminder: z.boolean().optional(),
    eveningReminderTime: z.string().regex(HHMM_REGEX, "Must be HH:MM").optional(),
    timezone: z.string().max(100).optional(),
    weeklyDigest: z.boolean().optional(),
    budgetAlerts: z.boolean().optional(),
    smartNudges: z.boolean().optional(),
    billReminders: z.boolean().optional(),
    wishAlerts: z.boolean().optional(),
    hideAmounts: z.boolean().optional(),
  })
  .passthrough();

/** One wishlist entry, as the client writes it. Unknown keys are refused. */
export const wishItemSchema = z
  .object({
    id: z.string().min(1).max(64),
    name: z.string().trim().min(1).max(80),
    amount: z.number().min(0.01).max(MAX_AMOUNT),
    addedAt: z.number().int().min(0),
    category: z.string().max(60).optional(),
    by: z.object({ month: z.number().int().min(1).max(12), year: z.number().int().min(2000).max(2200) }).strict().optional(),
    saved: z.number().min(0).max(MAX_AMOUNT).optional(),
    boughtAt: z.number().int().min(0).optional(),
    fromSavings: z.number().min(0).max(MAX_AMOUNT).optional(),
  })
  .strict();

/** A wishlist is for a handful of things, not a catalogue. */
export const MAX_WISHLIST = 100;

const settingsMutationData = z.object({
  salary: z.number().min(0).optional(),
  currency: z.string().max(3).optional(),
  categories: z.array(z.unknown()).optional(),
  customCategories: z.array(z.unknown()).optional(),
  hiddenDefaults: z.array(z.unknown()).optional(),
  categoryBudgets: z.record(z.string(), z.unknown()).optional(),
  recurringExpenses: z.array(z.unknown()).optional(),
  rolloverEnabled: z.boolean().optional(),
  rolloverHistory: z.record(z.string(), z.unknown()).optional(),
  monthlyBudgets: z.record(z.string(), z.unknown()).optional(),
  businessMode: z.boolean().optional(),
  multiCurrencyEnabled: z.boolean().optional(),
  dismissedRecurringSuggestions: z.array(z.unknown()).optional(),
  notificationPrefs: notificationPrefsSchema.optional(),
  wishlist: z.array(wishItemSchema).max(MAX_WISHLIST).optional(),
  essentialCategories: z.array(z.string().max(60)).max(200).nullable().optional(),
});

const ledgerMutationData = z.object({
  id: z.string().uuid().optional(),
  name: z.string().max(255).optional(),
  expectedAmount: z.number().min(0.01).max(MAX_AMOUNT).optional(),
  currency: z.string().max(3).optional(),
  status: z.string().max(20).optional(),
  dueDate: z.string().nullable().optional(),
  tags: z.array(z.unknown()).optional(),
  notes: z.string().max(2000).optional(),
  deletedAt: z.string().nullable().optional(),
});

const paymentMutationData = z.object({
  id: z.string().uuid().optional(),
  ledgerId: z.string().uuid().optional(),
  amount: z.number().min(0.01).max(MAX_AMOUNT).optional(),
  date: z.string().optional(),
  method: z.string().max(60).nullable().optional(),
  reference: z.string().max(255).nullable().optional(),
  notes: z.string().max(2000).nullable().optional(),
  deletedAt: z.string().nullable().optional(),
});

/**
 * A change that is still encrypted on the client has only an `__enc` field.
 * Zod would strip it and the server would apply an empty update and report
 * success, so refuse it outright instead.
 */
const refuseEncrypted = <T extends z.ZodTypeAny>(schema: T) =>
  z.preprocess((value) => {
    if (value !== null && typeof value === "object" && "__enc" in value) {
      return "encrypted-change-not-decrypted";
    }
    return value;
  }, schema);

const mutationConflictMeta = z.object({
  // Contested money field name (e.g. "amount", "expectedAmount"). No monetary
  // values are ever included here — only which field and which side won (R-8).
  field: z.string().max(40),
  choice: z.enum(["mine", "theirs"]),
});

const deleteNeedsId = {
  check: (m: { operation: string; id?: string }) => m.operation !== "delete" || m.id !== undefined,
  // A delete with no id would otherwise match every row in the workspace.
  params: { message: "A delete mutation requires an id", path: ["id"] },
};

const expenseMutation = z.object({
  table: z.literal("expenses"),
  operation: z.enum(["upsert", "delete"]),
  id: z.string().uuid().optional(),
  data: refuseEncrypted(expenseMutationData),
  clientVersion: z.number().int().min(1).optional(),
  idempotencyKey: z.string().max(64),
  conflict: mutationConflictMeta.optional(),
}).refine(deleteNeedsId.check, deleteNeedsId.params);

const settingsMutation = z.object({
  table: z.literal("workspace_settings"),
  operation: z.enum(["upsert", "delete"]),
  id: z.string().uuid().optional(),
  data: refuseEncrypted(settingsMutationData),
  clientVersion: z.number().int().min(1).optional(),
  idempotencyKey: z.string().max(64),
  conflict: mutationConflictMeta.optional(),
});

const ledgerMutation = z.object({
  table: z.literal("business_ledgers"),
  operation: z.enum(["upsert", "delete"]),
  id: z.string().uuid().optional(),
  data: refuseEncrypted(ledgerMutationData),
  clientVersion: z.number().int().min(1).optional(),
  idempotencyKey: z.string().max(64),
  conflict: mutationConflictMeta.optional(),
}).refine(deleteNeedsId.check, deleteNeedsId.params);

const paymentMutation = z.object({
  table: z.literal("business_payments"),
  operation: z.enum(["upsert", "delete"]),
  id: z.string().uuid().optional(),
  data: refuseEncrypted(paymentMutationData),
  clientVersion: z.number().int().min(1).optional(),
  idempotencyKey: z.string().max(64),
  conflict: mutationConflictMeta.optional(),
}).refine(deleteNeedsId.check, deleteNeedsId.params);

const mutationSchema = z.discriminatedUnion("table", [
  expenseMutation,
  settingsMutation,
  ledgerMutation,
  paymentMutation,
]);

export const syncCommitSchema = z.object({
  workspaceId: z.string().uuid(),
  mutations: z.array(mutationSchema).min(1).max(100),
});
