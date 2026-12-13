import { COPY_HEADERS, looksLikeCopy } from "@/lib/dataCopy";

describe("one Bring in a CSV: which reader gets the file", () => {
  test("our own copy goes back in as it is", () => {
    expect(looksLikeCopy("﻿" + COPY_HEADERS.join(","))).toBe(true);
    expect(looksLikeCopy('"Date","Category","Amount","Note"')).toBe(true);
    expect(looksLikeCopy("date;category;amount")).toBe(true);
  });

  test("bank statements go to the statement reader", () => {
    expect(looksLikeCopy("Date,Narration,Chq./Ref.No.,Value Dt,Withdrawal Amt.,Deposit Amt.,Closing Balance")).toBe(false);
    expect(looksLikeCopy("Txn Date,Value Date,Description,Ref No./Cheque No.,Debit,Credit,Balance")).toBe(false);
    expect(looksLikeCopy("Transaction Date,Transaction Type,Details,Amount,Balance")).toBe(false);
    expect(looksLikeCopy("")).toBe(false);
  });
});
