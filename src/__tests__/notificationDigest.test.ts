import {
  buildHistory,
  buildMonthPicture,
  budgetAlertTag,
  composeBills,
  composeEvening,
  composeMorning,
  composeWeekly,
  pickBudgetAlert,
  resolveMonthBudget,
  roughly,
} from "@/lib/notificationDigest";
import { getMonthSpine } from "@/lib/monthModel";
import { readFileSync } from "fs";
import { join } from "path";
import type { Expense, RecurringExpense } from "@/types";

const src = (p: string) => readFileSync(join(__dirname, "..", p), "utf8");

let n = 0;
function exp(day: number, amount: number, month = 12, year = 2026, extra: Partial<Expense> = {}): Expense {
  return {
    id: `e${++n}`, category: "food", amount, day, month, year,
    createdAt: 0, updatedAt: 0, deletedAt: null, deviceId: "t", ...extra,
  };
}
/** `perDay` every day from 1..through in the given month. */
function steady(perDay: number, through: number, month = 12, year = 2026): Expense[] {
  return Array.from({ length: through }, (_, i) => exp(i + 1, perDay, month, year));
}
const rent: RecurringExpense = {
  id: "r1", category: "bills", amount: 15000, day: 28, remark: "Rent",
  frequency: "monthly", active: true, createdAt: 0,
};
const DEC_15_NOON = new Date(2026, 11, 15, 12, 0);

describe("resolveMonthBudget", () => {
  test("override beats salary; rollover adds only a positive carry", () => {
    expect(resolveMonthBudget({ salary: 40000 }, 12, 2026)).toBe(40000);
    expect(resolveMonthBudget({ salary: 40000, monthlyBudgets: { "2026-12": 50000 } }, 12, 2026)).toBe(50000);
    expect(resolveMonthBudget({ salary: 40000, monthlyBudgets: { "2026-12": 0 } }, 12, 2026)).toBe(40000);
    const roll = { salary: 40000, rolloverEnabled: true, rolloverHistory: { "2026-11": 5000, "2025-12": -900 } };
    expect(resolveMonthBudget(roll, 12, 2026)).toBe(45000);
    expect(resolveMonthBudget(roll, 1, 2026)).toBe(40000); // Dec 2025 carry is negative
  });
});

describe("buildHistory", () => {
  test("skips months with no entries instead of counting them as zero", () => {
    const h = buildHistory([...steady(1000, 30, 11), exp(3, 500, 9)], 12, 2026);
    expect(h.map((m) => m.month)).toEqual([9, 11]);
  });
});

describe("roughly", () => {
  test("rounds estimates to a sensible step", () => {
    expect(roughly(46237)).toBe(46200);
    expect(roughly(2437)).toBe(2440);
    expect(roughly(1243500)).toBe(1244000);
  });
});

describe("pickBudgetAlert", () => {
  const none = new Set<string>();

  test("nothing when comfortably inside budget", () => {
    const p = buildMonthPicture({ expenses: steady(800, 15), recurring: [], budget: 40000, month: 12, year: 2026, now: DEC_15_NOON });
    expect(pickBudgetAlert(p, "INR", none)).toBeNull();
  });

  test("heading over: forecast-based, names the end figure and the per-day fix", () => {
    const p = buildMonthPicture({ expenses: steady(1800, 15), recurring: [], budget: 40000, month: 12, year: 2026, now: DEC_15_NOON });
    const a = pickBudgetAlert(p, "INR", none)!;
    expect(a.id).toBe("pace-over");
    expect(a.title).toBe("December is heading over");
    expect(a.body).toMatch(/ends near ₹5[0-9],[0-9]00 — about ₹1[0-9],[0-9]00 past your ₹40,000/);
    expect(a.body).toMatch(/Keeping to ₹[\d,]+ a day brings it back inside/);
    // 27,000 of 40,000 is under 75%, so that alert stays armed.
    expect(a.settles).toEqual(["pace-over"]);
    expect(a.tag).toBe("budget-pace-over-2026-12");
  });

  test("heading over waits until the forecast has some evidence", () => {
    const p = buildMonthPicture({ expenses: steady(3000, 2), recurring: [], budget: 40000, month: 12, year: 2026, now: new Date(2026, 11, 3, 12) });
    expect(pickBudgetAlert(p, "INR", none)).toBeNull();
  });

  test("bills still due that take the month over are stated as a fact, not a forecast", () => {
    const p = buildMonthPicture({ expenses: steady(1700, 15), recurring: [rent], budget: 40000, month: 12, year: 2026, now: DEC_15_NOON });
    const a = pickBudgetAlert(p, "INR", none)!;
    expect(a.id).toBe("pace-over");
    expect(a.body).toBe("₹25,500 spent and ₹15,000 of bills still to come already takes December ₹500 past ₹40,000.");
  });

  test("75% with an on-track forecast says so", () => {
    // 2,000/day for 15 days on a 40,000 budget → 75%, but with 16 quiet days after.
    const p = buildMonthPicture({
      expenses: [...steady(2000, 15), ...steady(400, 30, 11), ...steady(400, 31, 10), ...steady(400, 30, 9)],
      recurring: [], budget: 40000, month: 12, year: 2026, now: DEC_15_NOON,
    });
    const a = pickBudgetAlert(p, "INR", new Set(["pace-over"]))!;
    expect(a.id).toBe("spent-75");
    expect(a.title).toBe("75% of December is spent");
    expect(a.body.startsWith("₹30,000 of ₹40,000, with 17 days to go.")).toBe(true);
  });

  test("over budget beats everything and settles the rest", () => {
    const p = buildMonthPicture({ expenses: steady(3000, 15), recurring: [rent], budget: 40000, month: 12, year: 2026, now: DEC_15_NOON });
    const a = pickBudgetAlert(p, "INR", none)!;
    expect(a.id).toBe("over");
    expect(a.body).toBe("₹5,000 past your ₹40,000, with 17 days to go. ₹15,000 of bills is still to come.");
    expect(a.settles).toEqual(["over", "pace-over", "spent-75"]);
  });

  test("each alert is sent at most once a month", () => {
    const p = buildMonthPicture({ expenses: steady(3000, 15), recurring: [], budget: 40000, month: 12, year: 2026, now: DEC_15_NOON });
    expect(pickBudgetAlert(p, "INR", new Set(["over", "pace-over", "spent-75"]))).toBeNull();
    expect(budgetAlertTag("over", 1, 2027)).toBe("budget-over-2027-01");
  });

  test("no budget, no alert", () => {
    const p = buildMonthPicture({ expenses: steady(3000, 15), recurring: [], budget: 0, month: 12, year: 2026, now: DEC_15_NOON });
    expect(pickBudgetAlert(p, "INR", new Set())).toBeNull();
  });
});

describe("scheduled messages", () => {
  test("evening: today's total against the daily share", () => {
    const ex = [...steady(800, 14), exp(15, 1000), exp(15, 240)];
    const p = buildMonthPicture({ expenses: ex, recurring: [], budget: 31000, month: 12, year: 2026, now: new Date(2026, 11, 15, 21) });
    const m = composeEvening(p, 15, ex, "INR");
    expect(m.title).toBe("Today came to ₹1,240");
    expect(m.body).toBe("2 entries — ₹240 over your ₹1,000 day. The days left take a little less.");
    expect(m.url).toBe("/");
  });

  test("evening: nudges when nothing is logged", () => {
    const ex = steady(800, 14);
    const p = buildMonthPicture({ expenses: ex, recurring: [], budget: 31000, month: 12, year: 2026, now: new Date(2026, 11, 15, 21) });
    expect(composeEvening(p, 15, ex, "INR").title).toBe("Nothing on paper today");
  });

  test("weekly: week against week, and the month's pace", () => {
    const ex = [...steady(1000, 30, 11), ...steady(1000, 13)];
    const sun = new Date(2026, 11, 13, 21); // a Sunday
    const p = buildMonthPicture({ expenses: ex, recurring: [], budget: 40000, month: 12, year: 2026, now: sun });
    const m = composeWeekly(p, ex, sun, "INR");
    expect(m.body).toMatch(/^₹7,000 this week, the same as last week\. December is on pace for about ₹3[01],[0-9]00 of ₹40,000\.$/);
    expect(m.title).toBe("Your week on paper");
    expect(m.url).toBe("/analytics");
  });

  test("morning: the Month screen's per-day figure; silent once over", () => {
    const ok = buildMonthPicture({ expenses: steady(1000, 14), recurring: [], budget: 40000, month: 12, year: 2026, now: new Date(2026, 11, 15, 9) });
    const m = composeMorning(ok, new Date(2026, 11, 15, 9), "INR")!;
    expect(m.title).toBe(`₹${Math.floor(ok.spine.freePerDay).toLocaleString("en-IN")} is yours today`);
    const over = buildMonthPicture({ expenses: steady(3000, 14), recurring: [], budget: 40000, month: 12, year: 2026, now: new Date(2026, 11, 15, 9) });
    expect(composeMorning(over, new Date(2026, 11, 15, 9), "INR")).toBeNull();
  });

  test("morning: the figure is rounded down, the same as Today (24,516.13 over 20 days is 1,225, not 1,226)", () => {
    const base = buildMonthPicture({ expenses: steady(1000, 14), recurring: [], budget: 40000, month: 12, year: 2026, now: new Date(2026, 11, 15, 9) });
    const spine = getMonthSpine(41516.13, 0, 17000, 20);
    expect(spine.freePerDay).toBeGreaterThan(1225.5);
    const m = composeMorning({ ...base, spine }, new Date(2026, 11, 15, 9), "INR")!;
    expect(m.title).toBe("₹1,225 is yours today");
  });

  test("bills: due tomorrow across a month end, skipping logged ones", () => {
    const first = { ...rent, day: 1 };
    const out = composeBills([first], [], new Date(2026, 11, 31, 9), "INR");
    expect(out).toHaveLength(1);
    expect(out[0].title).toBe("Due tomorrow: Rent");
    expect(out[0].body).toBe("₹15,000. It's already counted in today's figure.");
    expect(out[0].tag).toBe("bill-reminder-r1-2027-01-01");
    const logged = composeBills([first], [exp(1, 15000, 1, 2027, { recurringId: "r1" })], new Date(2026, 11, 31, 9), "INR");
    expect(logged).toHaveLength(0);
  });
});

describe("client no longer re-sends alerts when paging months", () => {
  const hook = src("hooks/useNotifications.ts");
  test("no in-tab budget notifications", () => {
    expect(hook).not.toMatch(/tag:\s*`budget-/);
    expect(hook).not.toContain("LAST_BUDGET_ALERT_KEY");
  });
  test("push route uses the shared model and dedupes budget alerts", () => {
    const route = src("app/api/push/send/route.ts");
    expect(route).toContain("pickBudgetAlert");
    expect(route).toContain("push_deliveries");
    expect(route).not.toContain("MORNING_NUDGES");
    expect(route).not.toContain('url: "/expenses"');
  });
});

describe("BudgetScreen figures", () => {
  test("no fixed-width columns that collide on large amounts", () => {
    const s = src("components/you/BudgetScreen.tsx");
    expect(s).not.toMatch(/width:\s*84/);
    expect(s).toContain('flexWrap: "wrap"');
    expect(s).toContain('whiteSpace: "nowrap"');
  });
});
