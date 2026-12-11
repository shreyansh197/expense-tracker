/// <reference types="jest" />
import {
  registerSchema,
  loginSchema,
  totpVerifySchema,
  refreshSchema,
  syncChangesSchema,
  syncCommitSchema,
  notificationPrefsSchema,
} from "../lib/validators";

// =========== registerSchema ===========

describe("registerSchema", () => {
  test("accepts valid registration", () => {
    const result = registerSchema.safeParse({
      email: "user@example.com",
      password: "securepass",
    });
    expect(result.success).toBe(true);
  });

  test("accepts registration with optional name", () => {
    const result = registerSchema.safeParse({
      email: "user@example.com",
      password: "securepass",
      name: "John Doe",
    });
    expect(result.success).toBe(true);
  });

  test("rejects invalid email", () => {
    const result = registerSchema.safeParse({
      email: "not-an-email",
      password: "securepass",
    });
    expect(result.success).toBe(false);
  });

  test("rejects empty email", () => {
    const result = registerSchema.safeParse({ email: "", password: "securepass" });
    expect(result.success).toBe(false);
  });

  test("rejects short password (< 8 chars)", () => {
    const result = registerSchema.safeParse({
      email: "user@example.com",
      password: "short",
    });
    expect(result.success).toBe(false);
  });

  test("rejects password > 128 chars", () => {
    const result = registerSchema.safeParse({
      email: "user@example.com",
      password: "a".repeat(129),
    });
    expect(result.success).toBe(false);
  });

  test("accepts password exactly 8 chars", () => {
    const result = registerSchema.safeParse({
      email: "user@example.com",
      password: "12345678",
    });
    expect(result.success).toBe(true);
  });

  test("accepts password exactly 72 chars (bcrypt limit)", () => {
    const result = registerSchema.safeParse({
      email: "user@example.com",
      password: "a".repeat(72),
    });
    expect(result.success).toBe(true);
  });

  test("rejects password > 72 chars", () => {
    const result = registerSchema.safeParse({
      email: "user@example.com",
      password: "a".repeat(73),
    });
    expect(result.success).toBe(false);
  });

  test("rejects email > 255 chars", () => {
    const result = registerSchema.safeParse({
      email: "a".repeat(250) + "@b.com",
      password: "securepass",
    });
    expect(result.success).toBe(false);
  });

  test("rejects name > 120 chars", () => {
    const result = registerSchema.safeParse({
      email: "user@example.com",
      password: "securepass",
      name: "a".repeat(121),
    });
    expect(result.success).toBe(false);
  });

  test("accepts name exactly 120 chars", () => {
    const result = registerSchema.safeParse({
      email: "user@example.com",
      password: "securepass",
      name: "a".repeat(120),
    });
    expect(result.success).toBe(true);
  });
});

// =========== loginSchema ===========

describe("loginSchema", () => {
  test("accepts valid login", () => {
    const result = loginSchema.safeParse({
      email: "user@example.com",
      password: "anypassword",
    });
    expect(result.success).toBe(true);
  });

  test("rejects empty password", () => {
    const result = loginSchema.safeParse({
      email: "user@example.com",
      password: "",
    });
    expect(result.success).toBe(false);
  });

  test("rejects missing email", () => {
    const result = loginSchema.safeParse({ password: "anypassword" });
    expect(result.success).toBe(false);
  });

  test("rejects missing password", () => {
    const result = loginSchema.safeParse({ email: "user@example.com" });
    expect(result.success).toBe(false);
  });

  test("login does not require min 8 chars password (unlike register)", () => {
    const result = loginSchema.safeParse({
      email: "user@example.com",
      password: "x",
    });
    expect(result.success).toBe(true);
  });
});

// =========== totpVerifySchema ===========

describe("totpVerifySchema", () => {
  test("accepts valid 6-digit code", () => {
    expect(totpVerifySchema.safeParse({ code: "123456" }).success).toBe(true);
  });

  test("rejects non-numeric code", () => {
    expect(totpVerifySchema.safeParse({ code: "abcdef" }).success).toBe(false);
  });

  test("rejects 5-digit code", () => {
    expect(totpVerifySchema.safeParse({ code: "12345" }).success).toBe(false);
  });

  test("rejects 7-digit code", () => {
    expect(totpVerifySchema.safeParse({ code: "1234567" }).success).toBe(false);
  });

  test("rejects empty string", () => {
    expect(totpVerifySchema.safeParse({ code: "" }).success).toBe(false);
  });

  test("rejects code with spaces", () => {
    expect(totpVerifySchema.safeParse({ code: "12 456" }).success).toBe(false);
  });
});

// =========== refreshSchema ===========

describe("refreshSchema", () => {
  test("accepts non-empty refresh token", () => {
    expect(refreshSchema.safeParse({ refreshToken: "some-token" }).success).toBe(true);
  });

  test("rejects empty refresh token", () => {
    expect(refreshSchema.safeParse({ refreshToken: "" }).success).toBe(false);
  });

  test("rejects missing refreshToken", () => {
    expect(refreshSchema.safeParse({}).success).toBe(false);
  });
});

// =========== syncChangesSchema ===========

describe("syncChangesSchema", () => {
  const validUuid = "550e8400-e29b-41d4-a716-446655440000";

  test("accepts valid sync changes request", () => {
    const result = syncChangesSchema.safeParse({ workspaceId: validUuid });
    expect(result.success).toBe(true);
  });

  test("accepts with optional since datetime", () => {
    const result = syncChangesSchema.safeParse({
      workspaceId: validUuid,
      since: "2026-03-01T00:00:00Z",
    });
    expect(result.success).toBe(true);
  });

  test("rejects non-UUID workspaceId", () => {
    expect(syncChangesSchema.safeParse({ workspaceId: "bad-id" }).success).toBe(false);
  });

  test("rejects invalid since format", () => {
    const result = syncChangesSchema.safeParse({
      workspaceId: validUuid,
      since: "not-a-date",
    });
    expect(result.success).toBe(false);
  });
});

// =========== syncCommitSchema ===========

describe("syncCommitSchema", () => {
  const validUuid = "550e8400-e29b-41d4-a716-446655440000";
  const validMutation = {
    table: "expenses" as const,
    operation: "upsert" as const,
    data: { amount: 100 },
    idempotencyKey: "key-1",
  };

  test("accepts valid sync commit", () => {
    const result = syncCommitSchema.safeParse({
      workspaceId: validUuid,
      mutations: [validMutation],
    });
    expect(result.success).toBe(true);
  });

  test("rejects empty mutations array", () => {
    const result = syncCommitSchema.safeParse({
      workspaceId: validUuid,
      mutations: [],
    });
    expect(result.success).toBe(false);
  });

  test("rejects mutations array > 100 items", () => {
    const mutations = Array.from({ length: 101 }, (_, i) => ({
      ...validMutation,
      idempotencyKey: `key-${i}`,
    }));
    const result = syncCommitSchema.safeParse({
      workspaceId: validUuid,
      mutations,
    });
    expect(result.success).toBe(false);
  });

  test("accepts exactly 100 mutations", () => {
    const mutations = Array.from({ length: 100 }, (_, i) => ({
      ...validMutation,
      idempotencyKey: `key-${i}`,
    }));
    const result = syncCommitSchema.safeParse({
      workspaceId: validUuid,
      mutations,
    });
    expect(result.success).toBe(true);
  });

  test("rejects invalid table in mutation", () => {
    const result = syncCommitSchema.safeParse({
      workspaceId: validUuid,
      mutations: [{ ...validMutation, table: "users" }],
    });
    expect(result.success).toBe(false);
  });

  test("rejects invalid operation in mutation", () => {
    const result = syncCommitSchema.safeParse({
      workspaceId: validUuid,
      mutations: [{ ...validMutation, operation: "drop" }],
    });
    expect(result.success).toBe(false);
  });

  test("accepts delete operation with a target id", () => {
    const result = syncCommitSchema.safeParse({
      workspaceId: validUuid,
      mutations: [{ ...validMutation, operation: "delete", id: validUuid }],
    });
    expect(result.success).toBe(true);
  });

  test("rejects a delete with no id (would match every row in the workspace)", () => {
    for (const table of ["expenses", "business_ledgers", "business_payments"] as const) {
      const result = syncCommitSchema.safeParse({
        workspaceId: validUuid,
        mutations: [{ ...validMutation, table, operation: "delete" }],
      });
      expect(result.success).toBe(false);
    }
  });

  test("accepts all valid table types", () => {
    const tables = ["expenses", "workspace_settings", "business_ledgers", "business_payments"] as const;
    for (const table of tables) {
      const result = syncCommitSchema.safeParse({
        workspaceId: validUuid,
        mutations: [{ ...validMutation, table }],
      });
      expect(result.success).toBe(true);
    }
  });

  test("rejects idempotencyKey > 64 chars", () => {
    const result = syncCommitSchema.safeParse({
      workspaceId: validUuid,
      mutations: [{ ...validMutation, idempotencyKey: "a".repeat(65) }],
    });
    expect(result.success).toBe(false);
  });

  test("accepts a workspace_settings mutation with a valid quiet-hours window", () => {
    const result = syncCommitSchema.safeParse({
      workspaceId: validUuid,
      mutations: [
        {
          table: "workspace_settings",
          operation: "upsert",
          idempotencyKey: "key-settings-1",
          data: {
            notificationPrefs: {
              enabled: true,
              quietHoursEnabled: true,
              quietHoursStart: "22:00",
              quietHoursEnd: "07:00",
              quietHoursTimezone: "Asia/Kolkata",
            },
          },
        },
      ],
    });
    expect(result.success).toBe(true);
  });
});

// =========== notificationPrefsSchema (T-3.2.1) ===========

describe("notificationPrefsSchema", () => {
  test("accepts an empty object (all fields optional)", () => {
    expect(notificationPrefsSchema.safeParse({}).success).toBe(true);
  });

  test("accepts a same-day quiet-hours window (start < end)", () => {
    const result = notificationPrefsSchema.safeParse({
      quietHoursEnabled: true,
      quietHoursStart: "09:00",
      quietHoursEnd: "17:00",
    });
    expect(result.success).toBe(true);
  });

  test("accepts an overnight quiet-hours window (start > end)", () => {
    const result = notificationPrefsSchema.safeParse({
      quietHoursEnabled: true,
      quietHoursStart: "22:00",
      quietHoursEnd: "07:00",
    });
    expect(result.success).toBe(true);
  });

  test("accepts eveningReminderTime in HH:MM format", () => {
    expect(
      notificationPrefsSchema.safeParse({ eveningReminderTime: "21:00" }).success,
    ).toBe(true);
  });

  test("rejects malformed eveningReminderTime", () => {
    expect(
      notificationPrefsSchema.safeParse({ eveningReminderTime: "9pm" }).success,
    ).toBe(false);
  });

  test("passes through unrecognized fields for forward/backward compatibility", () => {
    const result = notificationPrefsSchema.safeParse({ enabled: true, futureField: "x" });
    expect(result.success).toBe(true);
    if (result.success) {
      expect((result.data as Record<string, unknown>).futureField).toBe("x");
    }
  });

  test("older prefs without any quiet-hours fields remain valid (sync migration compatibility)", () => {
    const legacy = {
      enabled: true,
      eveningReminder: true,
      eveningReminderTime: "21:00",
      weeklyDigest: false,
      budgetAlerts: true,
    };
    expect(notificationPrefsSchema.safeParse(legacy).success).toBe(true);
  });
});
