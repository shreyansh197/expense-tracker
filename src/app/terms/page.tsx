import Link from "next/link";
import "@/components/paper/paper.css";
import type { Metadata } from "next";
import { LEGAL, courtsPhrase } from "@/lib/legalInfo";

export const metadata: Metadata = {
  title: "Terms of Service – ExpenStream",
  description: "The terms for using ExpenStream: what it is, what it is not, and who is responsible for what.",
};

export default function TermsPage() {
  return (
    <div className="es-home" style={{ backgroundColor: "var(--paper)" }}>
      <article className="es-legal">
      <Link href="/" className="es-mono" style={{ display: "inline-flex", alignItems: "center", minHeight: 44, fontSize: 11, letterSpacing: "1.6px", color: "var(--ink-3)", textDecoration: "none" }}>
          ← BACK TO THE APP
        </Link>
      <h1 className="es-display">Terms of Service</h1>
      <p className="es-mono" style={{ fontSize: 11, letterSpacing: "1.2px", color: "var(--ink-3)", margin: "0 0 30px" }}>
        Last updated: {LEGAL.updated}
      </p>

      <section>
        <div>
          <h2>1. Agreement</h2>
          <p>
            These terms are an agreement between you and {LEGAL.operator} (“we”, “us”), who runs ExpenStream. By creating
            an account or using the app you agree to them and to our{" "}
            <Link href="/privacy">Privacy Policy</Link>. If you do not agree, please do not use the app.
          </p>
        </div>

        <div>
          <h2>2. What ExpenStream is</h2>
          <p>
            ExpenStream is a tool for recording your own spending and planning your own month. It shows a daily spending
            figure, lets you check a purchase (“Should I?”), keeps a wishlist and shows summaries of your entries. It
            works offline and syncs across your devices when you are signed in. It is free to use today. If we ever add
            paid features, we will tell you first and will not charge you for what you already use without your agreement.
          </p>
        </div>

        <div>
          <h2>3. What ExpenStream is not</h2>
          <ul>
            <li>It is not a bank, a payment app, a lender, an insurer or a wallet. It does not hold, move or lend money.</li>
            <li>
              We are not registered with the Reserve Bank of India, SEBI, IRDAI or PFRDA, and we are not a financial adviser,
              investment adviser, research analyst, tax adviser or accountant.
            </li>
            <li>
              The daily figure, “Should I?” answers, forecasts, tips and wishlist notes are simple calculations based on
              what you entered. They are estimates to help you think, not advice, and not a recommendation to buy, save
              or invest in anything. Check important decisions with a qualified professional.
            </li>
            <li>It does not connect to your bank accounts, so it only knows what you tell it. Entries you forget will not be counted.</li>
          </ul>
        </div>

        <div>
          <h2>4. Your account</h2>
          <ul>
            <li>You must be 18 or older. Indian law requires a parent’s verified consent for anyone younger, and we cannot check it.</li>
            <li>Give a real email address and keep your password and sign-in methods safe. You are responsible for activity under your account.</li>
            <li>Do not share one account between people. If you invite someone to a shared workspace, they can see and change what is in it.</li>
            <li>Tell us quickly if you think someone else has got into your account.</li>
          </ul>
        </div>

        <div>
          <h2>5. Using the app properly</h2>
          <p>You agree not to:</p>
          <ul>
            <li>break the law, or use the app to record or hide illegal activity;</li>
            <li>try to reach other people’s data, or probe, scan or overload our systems;</li>
            <li>send malware, or use bots or scrapers on the service;</li>
            <li>copy, resell or reverse-engineer the app, except as the law allows;</li>
            <li>create accounts in bulk or for abuse.</li>
          </ul>
          <p>We may limit or end access to an account that does this.</p>
        </div>

        <div>
          <h2>6. Your data</h2>
          <p>
            What you enter belongs to you. You give us permission to store, copy and process it only to run ExpenStream for
            you, as set out in the Privacy Policy. You can export it and delete it whenever you like. You are responsible
            for keeping what you enter accurate and for not entering anything you have no right to share.
          </p>
        </div>

        <div>
          <h2>7. Keep your own backup</h2>
          <p>
            We take care of your data but do not promise it can never be lost, for example through a fault, a mistake or a
            problem at one of our providers. Please export your data from time to time. If you delete something, or your
            account, we may be unable to bring it back.
          </p>
        </div>

        <div>
          <h2>8. Notifications and third parties</h2>
          <p>
            Notifications, sign-in with Google, exchange rates and email are provided with the help of other services, and
            their availability is outside our control. Exchange rates are shown for convenience and may be late or wrong.
            Notifications may show amounts on a locked screen unless you turn on “hide amounts”.
          </p>
        </div>

        <div>
          <h2>9. Our rights</h2>
          <p>
            The app, its design, the name ExpenStream and its code belong to us or our licensors. You may use the app as
            these terms allow, but you do not get ownership of any of it. If you send us feedback, we may use it to improve
            the app without owing you anything.
          </p>
        </div>

        <div>
          <h2>10. Availability and changes</h2>
          <p>
            ExpenStream is provided “as is” and “as available”. It can be down, change or stop. If we plan to end the
            service, we will tell you in the app and give you time to export your data. We may change these terms, and if
            the change matters we will tell you in the app before it applies. Using the app after that means you accept it.
          </p>
        </div>

        <div>
          <h2>11. Limits on our responsibility</h2>
          <p>
            As far as the law allows, we are not liable for loss that comes from relying on figures or tips in the app, for
            decisions you make about money, for lost entries, or for indirect or knock-on loss. Because the app is free, our
            total responsibility to you for anything connected with it is limited to the amount you paid us in the 12
            months before the claim, which is nothing while the app is free. Nothing here removes rights you have under law that cannot be removed,
            including for fraud or wilful misconduct.
          </p>
        </div>

        <div>
          <h2>12. Ending</h2>
          <p>
            You can stop at any time and delete your account in the app. We may suspend or close an account that breaks
            these terms or puts others at risk. Sections that by their nature should survive (such as 9, 11 and 13) do.
          </p>
        </div>

        <div>
          <h2>13. Law and disputes</h2>
          <p>
            These terms are governed by the laws of India. If we cannot sort out a disagreement by talking, it will be
            decided by {courtsPhrase()}. You can also use any consumer rights that apply to you.
          </p>
        </div>

        <div>
          <h2>14. Contact</h2>
          <p>
            Questions or complaints about these terms?{" "}
            <a href={`mailto:${LEGAL.email}`}>{LEGAL.email}</a>
          </p>
        </div>
      </section>
      </article>
    </div>
  );
}
