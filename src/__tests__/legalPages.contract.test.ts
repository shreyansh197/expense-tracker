/// <reference types="jest" />
import { courtsPhrase, LEGAL } from "@/lib/legalInfo";
import { readSource } from "./helpers/contractAssertions";

const privacy = readSource("app/privacy/page.tsx");
const terms = readSource("app/terms/page.tsx");

describe("legal pages tell the truth about this app", () => {
  test("privacy: no claim that the server encrypts individual fields or that RLS protects you", () => {
    expect(privacy).not.toMatch(/AES-256-GCM/);
    expect(privacy).not.toMatch(/row-level security/i);
    expect(privacy).not.toMatch(/bcrypt/i);
    expect(privacy).toContain("We can technically read the entries stored on our servers");
  });

  test("privacy: names every service that handles data", () => {
    for (const name of ["Vercel", "Supabase", "Resend", "Sentry", "Google"]) {
      expect(privacy).toContain(`<strong>${name}</strong>`);
    }
  });

  test("privacy: DPDP notice contents (data, purpose, rights, complaint, nominee, children, breach)", () => {
    expect(privacy).toContain("Digital Personal Data Protection Act, 2023");
    expect(privacy).toContain("Data Protection Board of India");
    expect(privacy).toContain("Nominate someone");
    expect(privacy).toContain("Withdraw consent");
    expect(privacy).toContain("aged 18 and over");
    expect(privacy).toContain("within 90 days");
    expect(privacy).toContain("Delete account");
  });

  test("privacy: replay promise matches the Sentry setting (errors only)", () => {
    const client = readSource("instrumentation-client.ts");
    expect(client).toContain("replaysSessionSampleRate: 0");
    expect(client).toContain("replaysOnErrorSampleRate: 1.0");
    expect(privacy).not.toContain("1 in 10");
  });

  test("terms: not a bank, not a regulated adviser, estimates only, 18+, Indian law", () => {
    expect(terms).toContain("not a bank");
    expect(terms).toContain("Reserve Bank of India, SEBI");
    expect(terms).toContain("not advice");
    expect(terms).toContain("You must be 18 or older");
    expect(terms).toContain("governed by the laws of India");
    expect(terms).toContain("courtsPhrase()");
  });

  test("neither page ships a placeholder", () => {
    for (const src of [privacy, terms]) {
      expect(src).not.toMatch(/\[[A-Za-z ]*(name|city|email|region)[A-Za-z ]*\]/i);
      expect(src).not.toContain("TODO");
    }
  });

  test("contact details come from one place and read fine with nothing set", () => {
    expect(privacy).toContain("LEGAL.email");
    expect(terms).toContain("LEGAL.email");
    expect(LEGAL.email).toMatch(/@/);
    expect(LEGAL.operator.length).toBeGreaterThan(5);
    expect(courtsPhrase()).toMatch(/^the courts (at .+, India|in India)$/);
  });
});
