/// <reference types="jest" />
import { scrubEvent, scrubMessage, scrubBreadcrumb } from "@/lib/sentryScrub";

describe("scrubMessage", () => {
  test("masks amounts of 4+ digits, with commas and decimals", () => {
    expect(scrubMessage("amount 50000 failed")).toBe("amount [n] failed");
    expect(scrubMessage("got 2,750 and 1,00,000.50")).toBe("got [n] and [n]");
    expect(scrubMessage("2894.75")).toBe("[n]");
  });
  test("keeps short numbers", () => {
    expect(scrubMessage("row 12 of 999")).toBe("row 12 of 999");
  });
  test("masks emails", () => {
    expect(scrubMessage("no user for jane.doe@example.com")).toBe("no user for [v]");
  });
  test("replaces quoted values of all three kinds", () => {
    expect(scrubMessage(`bad 'Rent' and "Mom's gift" and \`x\``)).toBe("bad [v] and [v] and [v]");
  });
  test("an unterminated quote drops the rest", () => {
    expect(scrubMessage("note 'secret stuff")).toBe("note [v]");
  });
  test("truncates long messages to 200 chars", () => {
    expect(scrubMessage("a".repeat(500)).length).toBe(200);
  });
  test("keeps Prisma error codes", () => {
    expect(scrubMessage("P2002 Unique constraint failed on the fields: (`email`)")).toBe(
      "P2002 Unique constraint failed on the fields: ([v])",
    );
    expect(scrubMessage("code P2025, amount 12345")).toBe("code P2025, amount [n]");
  });
});

describe("scrubEvent messages", () => {
  test("exception values keep type, lose values", () => {
    const e = scrubEvent({
      exception: { values: [{ type: "PrismaClientKnownRequestError", value: "P2002 on 'a@b.co' amount 55000", stacktrace: { x: 1 } }] },
    });
    expect(e.exception?.values?.[0]).toEqual({
      type: "PrismaClientKnownRequestError",
      value: "P2002 on [v] amount [n]",
      stacktrace: { x: 1 },
    });
  });
  test("event.message, logentry.message and breadcrumb messages", () => {
    const e = scrubEvent({
      message: "saved 12,000",
      logentry: { message: "hi %s 12000", params: ["x@y.co"] },
      breadcrumbs: [{ category: "ui", message: 'clicked "Pay 5000"' }],
    });
    expect(e.message).toBe("saved [n]");
    expect(e.logentry).toEqual({ message: "hi %s [n]" });
    expect(e.breadcrumbs?.[0].message).toBe("clicked [v]");
    expect(scrubBreadcrumb({ message: "x 99999" })?.message).toBe("x [n]");
  });
  test("events without messages are untouched", () => {
    expect(scrubEvent({ exception: { values: [{ type: "Error" }] } })).toEqual({ exception: { values: [{ type: "Error" }] } });
  });
});
