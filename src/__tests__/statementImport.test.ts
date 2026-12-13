import {
  buildReview,
  guessCategory,
  matchExisting,
  merchantOf,
  readAmount,
  readDate,
  readStatement,
  StatementError,
  tokenizeLoose,
} from "@/lib/statementImport";
import { DEFAULT_CATEGORIES_META } from "@/lib/categories";

const cats = DEFAULT_CATEGORIES_META;

describe("readDate", () => {
  it.each([
    ["04/12/2026", { day: 4, month: 12, year: 2026 }],
    ["04-12-26", { day: 4, month: 12, year: 2026 }],
    ["4 Dec 2026", { day: 4, month: 12, year: 2026 }],
    ["04-Dec-2026", { day: 4, month: 12, year: 2026 }],
    ["04 September 2026", { day: 4, month: 9, year: 2026 }],
    ["2026-12-04", { day: 4, month: 12, year: 2026 }],
    ["2026-12-04T10:15:00", { day: 4, month: 12, year: 2026 }],
    ["04/12/2026 18:40:11", { day: 4, month: 12, year: 2026 }],
  ])("reads %s", (raw, want) => expect(readDate(raw)).toEqual(want));

  it.each(["31/02/2026", "Opening Balance", "", "13/13/2026", "12/2026"])("refuses %p", (raw) => {
    expect(readDate(raw)).toBeNull();
  });
});

describe("readAmount", () => {
  it("reads Indian grouping, symbols and markers", () => {
    expect(readAmount("1,23,456.50")).toEqual({ value: 123456.5, negative: false, mark: null });
    expect(readAmount("₹2,240.00")?.value).toBe(2240);
    expect(readAmount("(500.00)")).toMatchObject({ value: 500, negative: true });
    expect(readAmount("-180")).toMatchObject({ value: 180, negative: true });
    expect(readAmount("1,200.00 Cr")).toMatchObject({ value: 1200, mark: "cr" });
    expect(readAmount("640.00 DR")).toMatchObject({ value: 640, mark: "dr" });
  });
  it("refuses what is not a number", () => {
    for (const s of ["", "-", "abc", "1.2.3", "12e5"]) expect(readAmount(s)).toBeNull();
  });
});

describe("tokenizeLoose", () => {
  it("keeps a stray quote as text and honours quoted commas", () => {
    expect(tokenizeLoose('a,b\n5" TV,"1,200.00"\n')).toEqual([["a", "b"], ['5" TV', "1,200.00"]]);
  });
  it("reads tab-separated files", () => {
    expect(tokenizeLoose("Txn Date\tDebit\n1 Dec 2026\t50\n")).toEqual([["Txn Date", "Debit"], ["1 Dec 2026", "50"]]);
  });
  it("strips Excel's =\"…\" guard", () => {
    expect(tokenizeLoose('ref\n="00123"\n')).toEqual([["ref"], ["00123"]]);
  });
});

describe("readStatement — real layouts", () => {
  it("HDFC: header under the account details, withdrawal and deposit columns", () => {
    const csv = [
      "HDFC BANK Ltd.,,,,,,",
      "Account No :,50100123456789,,,,,",
      "Statement From : 01/12/2026 To : 12/12/2026,,,,,,",
      ",,,,,,",
      "Date,Narration,Chq./Ref.No.,Value Dt,Withdrawal Amt.,Deposit Amt.,Closing Balance",
      "04/12/26,UPI-BIGBASKET-bigbasket@hdfcbank-HDFC0000001-433812345678-UPI,0000433812345678,04/12/26,2240.00,,48760.00",
      "06/12/26,UPI-DELHI METRO RAIL-dmrc@icici-ICIC0000001-433912345678-UPI,0000433912345678,06/12/26,180.00,,48580.00",
      "07/12/26,SALARY DEC 2026 ACME,000000,07/12/26,,55000.00,103580.00",
      "**Closing balance,,,,,,103580.00",
    ].join("\n");
    const r = readStatement(csv);
    expect(r.lines.map((l) => [l.day, l.month, l.amount])).toEqual([
      [4, 12, 2240],
      [6, 12, 180],
    ]);
    expect(r.credits).toBe(1);
    expect(r.unreadable).toBe(1);
  });

  it("SBI: tab-separated, '1 Dec 2026' dates, Debit and Credit columns", () => {
    const tsv = [
      "Account Name\t:\tMr. S",
      "Txn Date\tValue Date\tDescription\tRef No./Cheque No.\tDebit\tCredit\tBalance",
      "8 Dec 2026\t8 Dec 2026\tTO TRANSFER-UPI/DR/433812/SWIGGY/YESB/swiggy@yesb/Payment--\tTRANSFER TO 4897\t520.00\t \t1,02,540.00",
      "9 Dec 2026\t9 Dec 2026\tTO TRANSFER-UPI/DR/433813/Apollo Pharmacy/HDFC/apollo@hdfc/--\tTRANSFER TO 4897\t430.00\t \t1,02,110.00",
    ].join("\n");
    const r = readStatement(tsv);
    expect(r.lines).toHaveLength(2);
    expect(r.lines[0]).toMatchObject({ day: 8, month: 12, year: 2026, amount: 520 });
  });

  it("ICICI: transaction date preferred over value date", () => {
    const csv = [
      "S No.,Value Date,Transaction Date,Cheque Number,Transaction Remarks,Withdrawal Amount (INR ),Deposit Amount (INR ),Balance (INR )",
      "1,05/12/2026,04/12/2026,-,UPI/433812/Zomato/zomato@icici/Paid via,640.00,0.00,1000.00",
    ].join("\n");
    expect(readStatement(csv).lines[0]).toMatchObject({ day: 4, amount: 640 });
  });

  it("Axis: DR and CR columns", () => {
    const csv = "Tran Date,CHQNO,PARTICULARS,DR,CR,BAL,SOL\n10-12-2026,,UPI/P2A/433/RAHUL S/okaxis,640.00,,900.00,1\n11-12-2026,,NEFT CR ACME,,100.00,1000,1";
    const r = readStatement(csv);
    expect(r.lines).toHaveLength(1);
    expect(r.credits).toBe(1);
  });

  it("Kotak: one amount column with a Dr / Cr marker", () => {
    const csv = [
      "Sl. No.,Transaction Date,Value Date,Description,Chq / Ref No.,Amount,Dr / Cr,Balance,Dr / Cr",
      "1,01-12-2026,01-12-2026,UPI/NETFLIX/433,UPI-1,649.00,DR,10000.00,CR",
      "2,02-12-2026,02-12-2026,IMPS refund,IMPS-1,200.00,CR,10200.00,CR",
    ].join("\n");
    const r = readStatement(csv);
    expect(r.lines.map((l) => l.amount)).toEqual([649]);
    expect(r.credits).toBe(1);
  });

  it("a card statement: unsigned amounts, payments marked Cr", () => {
    const csv = "Date,Transaction Details,Amount (in Rs.)\n03/12/2026,AMAZON PAY INDIA,\"1,499.00\"\n05/12/2026,PAYMENT RECEIVED - THANK YOU,\"12,000.00 Cr\"";
    const r = readStatement(csv);
    expect(r.lines.map((l) => l.amount)).toEqual([1499]);
    expect(r.credits).toBe(1);
  });

  it("a signed amount column: negative is money out", () => {
    const csv = "Date,Description,Amount\n2026-12-01,Uber trip,-312.40\n2026-12-02,Transfer from Asha,50";
    const r = readStatement(csv);
    expect(r.lines.map((l) => l.amount)).toEqual([312.4]);
    expect(r.credits).toBe(1);
  });

  it("explains what it cannot read", () => {
    expect(() => readStatement("hello,world\n1,2")).toThrow(StatementError);
    expect(() => readStatement("%PDF-1.7 …")).toThrow(/PDF or Excel/);
  });
});

describe("merchantOf", () => {
  it.each([
    ["UPI-BIGBASKET-bigbasket@hdfcbank-HDFC0000001-433812345678-UPI", "Bigbasket"],
    ["TO TRANSFER-UPI/DR/433812/SWIGGY/YESB/swiggy@yesb/Payment--", "Swiggy"],
    ["UPI/433812/Zomato/zomato@icici/Paid via", "Zomato"],
    ["POS 451234XXXXXX1234 AMAZON PAY IN", "Amazon"],
    ["ATM WDL 12345 MG ROAD", "Cash withdrawal"],
    ["UPI/P2A/433/RAHUL S/okaxis", "Rahul S"],
  ])("%s → %s", (n, want) => expect(merchantOf(n)).toBe(want));
});

describe("guessCategory", () => {
  it("places the obvious ones", () => {
    expect(guessCategory("UPI-SWIGGY-swiggy@axis", cats)).toEqual({ kind: "sure", category: "eat-out" });
    expect(guessCategory("UPI-BIGBASKET", cats)).toEqual({ kind: "sure", category: "groceries" });
    expect(guessCategory("SWIGGY INSTAMART", cats)).toEqual({ kind: "sure", category: "groceries" });
    expect(guessCategory("DELHI METRO RAIL", cats)).toEqual({ kind: "sure", category: "transport" });
    expect(guessCategory("NETFLIX.COM", cats)).toEqual({ kind: "sure", category: "subscriptions" });
    expect(guessCategory("ACH D- ZERODHA SIP", cats)).toEqual({ kind: "sure", category: "sip-nps" });
  });
  it("hints at health when there is no health category", () => {
    expect(guessCategory("Apollo Pharmacy", cats)).toMatchObject({ kind: "maybe", hint: "HEALTH?" });
  });
  it("uses a custom category whose name appears", () => {
    const withGym = [...cats, { id: "gym-x1", label: "Gym", color: "#000", bgColor: "#000", icon: "" }];
    const withRent = [...cats, { id: "rent-a1", label: "Rent", color: "#000", bgColor: "#000", icon: "" }];
    expect(guessCategory("CULT FIT GYM", withGym)).toEqual({ kind: "none" }); // "gym" is under four letters
    expect(guessCategory("NEFT RENT DEC LANDLORD", withRent)).toEqual({ kind: "sure", category: "rent-a1" });
  });
  it("leaves a payment to a person for the person", () => {
    expect(guessCategory("UPI/P2A/433/RAHUL S/okaxis", cats)).toEqual({ kind: "person" });
  });
});

describe("matchExisting", () => {
  const line = (line: number, day: number, amount: number) => ({ line, day, month: 12, year: 2026, amount, narration: "" });
  it("matches the same amount a day either side, each entry once", () => {
    const existing = [
      { id: "a", day: 8, month: 12, year: 2026, amount: 520, deletedAt: null },
      { id: "b", day: 1, month: 12, year: 2026, amount: 999, deletedAt: null },
    ];
    const m = matchExisting([line(1, 9, 520), line(2, 9, 520), line(3, 4, 999)], existing);
    expect([...m.entries()]).toEqual([[1, "a"]]);
  });
  it("ignores deleted entries", () => {
    const m = matchExisting([line(1, 8, 520)], [{ id: "a", day: 8, month: 12, year: 2026, amount: 520, deletedAt: 1 }]);
    expect(m.size).toBe(0);
  });
});

describe("buildReview", () => {
  it("sorts by date and carries the match", () => {
    const read = { lines: [{ line: 3, day: 9, month: 12, year: 2026, amount: 50, narration: "UBER" }, { line: 2, day: 4, month: 12, year: 2026, amount: 20, narration: "x" }], credits: 0, unreadable: 0 };
    const rows = buildReview(read, [{ id: "e", day: 9, month: 12, year: 2026, amount: 50, deletedAt: null }], cats);
    expect(rows.map((r) => r.key)).toEqual([2, 3]);
    expect(rows[1].alreadyId).toBe("e");
  });
});
