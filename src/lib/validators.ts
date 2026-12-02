import { z } from "zod";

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
  code: z.string().min(6).max(8),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().max(72).optional(),
  newPassword: z.string().min(8, "Password must be at least 8 characters").max(72),
});

export const profileUpdateSchema = z.object({
  name: z.string().max(120).optional(),
  avatarUrl: z.string().url().max(2048).nullable().optional(),
});

export const passkeyLoginOptionsSchema = z.object({
  email: z.string().email().max(255).optional(),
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

// ── Magic Link ───────────────────────────────────────────────

export const magicLinkRequestSchema = z.object({
  email: z.string().email().max(255),
});

// ── Workspace ────────────────────────────────────────────────

export const createWorkspaceSchema = z.object({
  name: z.string().min(1).max(120),
});

// ── Invite ───────────────────────────────────────────────────

export const createInviteSchema = z.object({
  role: z.enum(["ADMIN", "MEMBER"]).default("MEMBER"),
  expiresInMinutes: z.number().int().min(15).max(10080).default(1440), // 15min to 7 days
});

export const acceptInviteSchema = z.object({
  token: z.string().min(1),
});

// ── Device Link ──────────────────────────────────────────────

export const acceptDeviceLinkSchema = z.object({
  token: z.string().min(1),
});

// ── Sync ─────────────────────────────────────────────────────

export const syncChangesSchema = z.object({
  workspaceId: z.string().uuid(),
  since: z.string().datetime().optional(),
});

// Per-table data schemas for sync mutations
// Maximum amount for any single financial entry (10 million)
const MAX_AMOUNT = 10_000_000;

const expenseMutationData = z.object({
  id: z.string().uuid().optional(),
  category: z.string().max(60).optional(),
  amount: z.number().min(0.01, "Amount must be at least 0.01").max(MAX_AMOUNT, `Amount cannot exceed ${MAX_AMOUNT.toLocaleString()}`).optional(),
  currency: z.string().max(3).nullable().optional(),
  day: z.number().int().min(1).max(31).optional(),
  month: z.number().int().min(1).max(12).optional(),
  year: z.number().int().min(2000).max(2100).optional(),
  remark: z.string().max(255).nullable().optional(),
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

// NotificationPrefs (T-3.2.1): quiet-hours guard allows a same-day window
// (start < end, e.g. "09:00"–"17:00") or an overnight wrap-around window
// (start > end, e.g. "22:00"–"07:00"). Only an identical start/end is
// rejected — it is ambiguous (either a zero-length or a full-24h window).
// `.passthrough()` keeps older/newer clients forward- and backward-compatible
// with fields this schema doesn't yet know about.
export const notificationPrefsSchema = z
  .object({
    enabled: z.boolean().optional(),
    eveningReminder: z.boolean().optional(),
    eveningReminderTime: z.string().regex(HHMM_REGEX, "Must be HH:MM").optional(),
    timezone: z.string().max(100).optional(),
    weeklyDigest: z.boolean().optional(),
    budgetAlerts: z.boolean().optional(),
    smartNudges: z.boolean().optional(),
    quietHoursEnabled: z.boolean().optional(),
    quietHoursStart: z.string().regex(HHMM_REGEX, "Quiet hours start must be HH:MM").optional(),
    quietHoursEnd: z.string().regex(HHMM_REGEX, "Quiet hours end must be HH:MM").optional(),
    quietHoursTimezone: z.string().max(100).optional(),
  })
  .passthrough()
  .refine(
    (data) =>
      data.quietHoursStart === undefined ||
      data.quietHoursEnd === undefined ||
      data.quietHoursStart !== data.quietHoursEnd,
    {
      message: "Quiet hours start and end cannot be identical",
      path: ["quietHoursEnd"],
    },
  );

const settingsMutationData = z.object({
  salary: z.number().min(0).optional(),
  currency: z.string().max(3).optional(),
  categories: z.array(z.unknown()).optional(),
  customCategories: z.array(z.unknown()).optional(),
  hiddenDefaults: z.array(z.unknown()).optional(),
  categoryBudgets: z.record(z.string(), z.unknown()).optional(),
  recurringExpenses: z.array(z.unknown()).optional(),
  savedFilters: z.array(z.unknown()).optional(),
  goals: z.array(z.unknown()).optional(),
  rolloverEnabled: z.boolean().optional(),
  rolloverHistory: z.record(z.string(), z.unknown()).optional(),
  monthlyBudgets: z.record(z.string(), z.unknown()).optional(),
  businessMode: z.boolean().optional(),
  revenueExpectations: z.array(z.unknown()).optional(),
  businessTags: z.array(z.unknown()).optional(),
  multiCurrencyEnabled: z.boolean().optional(),
  dashboardLayout: z.unknown().optional(),
  dismissedRecurringSuggestions: z.array(z.unknown()).optional(),
  autoRules: z.array(z.unknown()).optional(),
  achievements: z.array(z.unknown()).optional(),
  activeChallenges: z.array(z.unknown()).optional(),
  accentColor: z.string().max(20).optional(),
  sunsetTheme: z.boolean().optional(),
  notificationPrefs: notificationPrefsSchema.optional(),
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
  data: expenseMutationData,
  clientVersion: z.number().int().min(1).optional(),
  idempotencyKey: z.string().max(64),
  conflict: mutationConflictMeta.optional(),
}).refine(deleteNeedsId.check, deleteNeedsId.params);

const settingsMutation = z.object({
  table: z.literal("workspace_settings"),
  operation: z.enum(["upsert", "delete"]),
  id: z.string().uuid().optional(),
  data: settingsMutationData,
  clientVersion: z.number().int().min(1).optional(),
  idempotencyKey: z.string().max(64),
  conflict: mutationConflictMeta.optional(),
});

const ledgerMutation = z.object({
  table: z.literal("business_ledgers"),
  operation: z.enum(["upsert", "delete"]),
  id: z.string().uuid().optional(),
  data: ledgerMutationData,
  clientVersion: z.number().int().min(1).optional(),
  idempotencyKey: z.string().max(64),
  conflict: mutationConflictMeta.optional(),
}).refine(deleteNeedsId.check, deleteNeedsId.params);

const paymentMutation = z.object({
  table: z.literal("business_payments"),
  operation: z.enum(["upsert", "delete"]),
  id: z.string().uuid().optional(),
  data: paymentMutationData,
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

// ── Settings update ──────────────────────────────────────────

export const updateSettingsSchema = z.object({
  salary: z.number().min(0).optional(),
  currency: z.string().length(3).optional(),
  categories: z.array(z.string()).optional(),
  customCategories: z.array(z.unknown()).optional(),
  hiddenDefaults: z.array(z.string()).optional(),
  categoryBudgets: z.record(z.string(), z.number()).optional(),
  recurringExpenses: z.array(z.unknown()).optional(),
  savedFilters: z.array(z.unknown()).optional(),
  goals: z.array(z.unknown()).optional(),
  rolloverEnabled: z.boolean().optional(),
  rolloverHistory: z.record(z.string(), z.number()).optional(),
  businessMode: z.boolean().optional(),
  revenueExpectations: z.array(z.unknown()).optional(),
  businessTags: z.array(z.string()).optional(),
});
