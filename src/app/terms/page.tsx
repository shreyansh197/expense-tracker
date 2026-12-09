import Link from "next/link";
import "@/components/paper/paper.css";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Terms of Service – ExpenStream",
  description: "The terms and conditions governing use of ExpenStream.",
};

export default function TermsPage() {
  return (
    <div className="es-home" style={{ background: "var(--paper)" }}>
      <article className="es-legal">
      <Link href="/" className="es-mono" style={{ display: "inline-flex", alignItems: "center", minHeight: 44, fontSize: 11, letterSpacing: "1.6px", color: "var(--ink-3)", textDecoration: "none" }}>
          ← BACK TO THE APP
        </Link>
      <h1 className="es-display">Terms of Service</h1>
      <p className="es-mono" style={{ fontSize: 11, letterSpacing: "1.2px", color: "var(--ink-3)", margin: "0 0 30px" }}>
        Effective date: January 1, 2025 · Last updated: January 1, 2025
      </p>

      <section>
        <div>
          <h2>
            1. Acceptance
          </h2>
          <p>
            By creating an account or using ExpenStream, you agree to these Terms. If you do not agree, please do not
            use the app.
          </p>
        </div>

        <div>
          <h2>
            2. The Service
          </h2>
          <p>
            ExpenStream is a personal expense tracker. We provide tools to log expenses, set budgets, track goals,
            and analyse spending patterns. The service is provided &quot;as is&quot; and may be updated, modified, or
            discontinued at any time.
          </p>
        </div>

        <div>
          <h2>
            3. Your Account
          </h2>
          <ul>
            <li>You are responsible for keeping your credentials secure.</li>
            <li>You must be at least 13 years old to use ExpenStream.</li>
            <li>You may not share your account with others.</li>
            <li>You are responsible for all activity that occurs under your account.</li>
          </ul>
        </div>

        <div>
          <h2>
            4. Acceptable Use
          </h2>
          <p>You agree not to:</p>
          <ul>
            <li>Attempt to reverse-engineer, scrape, or abuse the service.</li>
            <li>Use the service for any unlawful purpose.</li>
            <li>Attempt to access other users&apos; data.</li>
            <li>Introduce malware, denial-of-service attacks, or automated abuse.</li>
          </ul>
        </div>

        <div>
          <h2>
            5. Your Data
          </h2>
          <p>
            You own your expense data. By using the service you grant us permission to store and process it solely to
            provide the service to you. We do not claim ownership of your data and will not use it for purposes other
            than operating ExpenStream. See our{" "}
            <Link href="/privacy">
              Privacy Policy
            </Link>{" "}
            for full details.
          </p>
        </div>

        <div>
          <h2>
            6. Disclaimers
          </h2>
          <p>
            ExpenStream is not a financial advisor. Data shown in the app is for personal informational purposes only
            and should not be relied upon for financial decisions. We make no warranties about the accuracy of
            currency exchange rates or other third-party data.
          </p>
        </div>

        <div>
          <h2>
            7. Limitation of Liability
          </h2>
          <p>
            To the maximum extent permitted by law, ExpenStream and its operators shall not be liable for any
            indirect, incidental, or consequential damages arising from your use of the service, including data loss.
            We strongly encourage you to use the CSV/JSON export feature to maintain your own backups.
          </p>
        </div>

        <div>
          <h2>
            8. Changes to These Terms
          </h2>
          <p>
            We may update these Terms at any time. Continued use after changes are posted constitutes acceptance.
            Material changes will be communicated in-app.
          </p>
        </div>

        <div>
          <h2>
            9. Governing Law
          </h2>
          <p>
            These Terms are governed by the laws of the jurisdiction in which the operator is based, without regard
            to conflict of law principles.
          </p>
        </div>

        <div>
          <h2>
            10. Contact
          </h2>
          <p>
            Questions about these Terms?{" "}
            <a href="mailto:legal@expenstream.app">
              legal@expenstream.app
            </a>
          </p>
        </div>
      </section>
      </article>
    </div>
  );
}
