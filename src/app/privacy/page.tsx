import Link from "next/link";
import "@/components/paper/paper.css";
import type { Metadata } from "next";
import { LEGAL } from "@/lib/legalInfo";

export const metadata: Metadata = {
  title: "Privacy Policy – ExpenStream",
  description: "What ExpenStream collects, why, who handles it, how long it is kept, and how to use your rights.",
};

export default function PrivacyPage() {
  return (
    <div className="es-home" style={{ backgroundColor: "var(--paper)" }}>
      <article className="es-legal">
      <Link href="/" className="es-mono" style={{ display: "inline-flex", alignItems: "center", minHeight: 44, fontSize: 11, letterSpacing: "1.6px", color: "var(--ink-3)", textDecoration: "none" }}>
          ← BACK TO THE APP
        </Link>
      <h1 className="es-display">Privacy Policy</h1>
      <p className="es-mono" style={{ fontSize: 11, letterSpacing: "1.2px", color: "var(--ink-3)", margin: "0 0 30px" }}>
        Last updated: {LEGAL.updated}
      </p>

      <section>
        <div>
          <h2>1. Who we are</h2>
          <p>
            ExpenStream (“we”, “us”, “the app”) is a personal expense tracker that works in your browser and can be
            installed on your phone or computer. It is run by {LEGAL.operator} in India. For the data described here
            we decide why and how it is used, which Indian law calls a “Data Fiduciary”. This page is the notice we
            give you before you create an account, and it follows India’s Digital Personal Data Protection Act, 2023 and
            its 2025 Rules, whose main duties start on 13 May 2027. We are following them now.
          </p>
        </div>

        <div>
          <h2>2. What we collect, and why</h2>
          <ul>
            <li>
              <strong>Account</strong> – your email address, and a name and profile picture if you sign in with Google. If you
              use a password, we keep only a scrambled (hashed) version. If you turn on two-step sign-in or passkeys, we
              keep the secret or public key needed for them. <em>Why:</em> to sign you in and keep your account yours.
            </li>
            <li>
              <strong>Your money entries</strong> – the amount, category, date, optional note, whether it repeats, and
              the currency. <em>Why:</em> to show your daily number, your month and your year, and to sync across your devices.
            </li>
            <li>
              <strong>Your settings and plans</strong> – monthly budget or salary figure, categories and limits, recurring
              items, wishlist items with their prices and amounts you put by, and notification choices. If you use the
              optional business ledger, the people and payments you enter there. <em>Why:</em> the same.
            </li>
            <li>
              <strong>Devices and sign-ins</strong> – a device name, the type of device and browser (user agent), when it
              was last used, and a one-way scrambled form of your IP address. We do not store your plain IP address.
              <em> Why:</em> to let you see and sign out your devices, to limit abuse, and to investigate problems.
            </li>
            <li>
              <strong>Notifications</strong> – if you turn on notifications, your browser’s push address and keys, and your
              reminder times. Messages can show amounts unless you turn on “hide amounts”. <em>Why:</em> to send what you asked for.
            </li>
            <li>
              <strong>Problem reports</strong> – when the app crashes, a report goes to our error-monitoring service
              (Sentry) with the technical details. We remove your email, amounts, notes and request contents before it is
              sent. When an error happens we may also get a short replay of the screen leading up to it, with all text and
              inputs masked. <em>Why:</em> to find and fix bugs.
            </li>
            <li>
              <strong>Other</strong> – if you ask for help we keep your message. We keep a short security log (what happened
              and when, with the scrambled IP) so that we can spot abuse.
            </li>
          </ul>
          <p>
            You choose what to enter. Notes can contain anything you type, so please do not put information in them that
            you would not want stored.
          </p>
        </div>

        <div>
          <h2>3. What we do not do</h2>
          <ul>
            <li>We do not ask for your bank login, card number, UPI PIN or OTP, and we do not read your SMS or email.</li>
            <li>We do not connect to your bank accounts or move money.</li>
            <li>We do not sell your data, show ads, or use advertising or cross-site tracking tools.</li>
            <li>We do not build profiles about you to sell or to decide things about you.</li>
          </ul>
        </div>

        <div>
          <h2>4. Your consent, and how to withdraw it</h2>
          <p>
            We use your data because you gave it to us to run the app, which is your consent for the purposes above. We
            may also use it where the law allows without asking, for example to answer a legal order or to keep our service
            safe. You can withdraw consent at any time by deleting your account (section 9). Withdrawing does not undo
            anything we already did with your data, and the app cannot work without it.
          </p>
        </div>

        <div>
          <h2>5. Who handles data for us</h2>
          <p>We use these services to run ExpenStream. Each receives only what it needs.</p>
          <ul>
            <li><strong>Vercel</strong> – hosts the app and our server code.</li>
            <li><strong>Supabase</strong> – hosts the database. It encrypts stored data and backups, and your region is chosen when the project is created.</li>
            <li><strong>Resend</strong> – sends the password-reset email, so it sees your email address and the link.</li>
            <li><strong>Sentry</strong> – receives the problem reports described above.</li>
            <li><strong>Google</strong> – only if you choose “Sign in with Google”. We ask for your email, name and picture, nothing else.</li>
            <li><strong>Push services run by your browser’s maker</strong> (Google, Apple, Microsoft or Mozilla) – deliver notifications you turned on.</li>
            <li>
              <strong>Exchange-rate services</strong> – your device fetches currency rates directly from Frankfurter or a public
              currency data service. Your entries are not sent to them, but they can see your IP address, as any website does.
            </li>
          </ul>
          <p>We share data with authorities only when the law requires it.</p>
        </div>

        <div>
          <h2>6. Where your data lives</h2>
          <p>
            On your device, ExpenStream keeps a copy in your browser’s storage so it works offline. Changes waiting to sync
            are encrypted on the device. After you sign in, your data is also held on our servers and database, which may be
            outside India. Indian law allows this, and we choose providers that encrypt data and use secure connections.
          </p>
        </div>

        <div>
          <h2>7. How we protect it</h2>
          <ul>
            <li>All traffic uses HTTPS. Stored data and backups at our database host are encrypted.</li>
            <li>Passwords are stored hashed. Sign-in uses short-lived tokens, and each sign-in can be ended from your account.</li>
            <li>Each account can only reach its own workspace, and our servers check this on every request.</li>
            <li>
              We can technically read the entries stored on our servers, because the app needs to sync them. We limit who has
              access and we do not look at your entries.
            </li>
            <li>No system is perfectly secure. If a breach affects you, we will tell you and the Data Protection Board of India as the law requires.</li>
          </ul>
        </div>

        <div>
          <h2>8. How long we keep it</h2>
          <ul>
            <li>Your account and entries: until you delete them or your account.</li>
            <li>Sign-in sessions: they expire after a set time, and ended ones are removed about 30 days after they end. Notification messages we sent are removed after 45 days, and one-time sign-in and reset codes the day after they are used or expire.</li>
            <li>Problem reports: for a limited period set in our monitoring account.</li>
            <li>Security log: when you delete your account, your user ID and any details are removed from it, leaving only what happened, when, and the scrambled IP.</li>
            <li>We may keep something longer only if the law requires it.</li>
          </ul>
        </div>

        <div>
          <h2>9. Your rights, and how to use them</h2>
          <ul>
            <li><strong>See and download your data</strong> – use the export in the app (Data), which gives you a CSV file.</li>
            <li><strong>Correct it</strong> – edit any entry or setting in the app.</li>
            <li><strong>Erase it</strong> – “Delete everything” in Data removes your entries and settings. “Delete account” in Account removes your account and its data from our database, including your notification settings. Both are permanent. Copies already made by backups at our host may take a short time to disappear. Our hosting, error-monitoring and email providers (section 5) may keep their own short-lived technical records, such as a reset email sent to you or an error report, under their own retention periods; we do not control those.</li>
            <li><strong>Withdraw consent, or ask a question</strong> – email us.</li>
            <li><strong>Nominate someone</strong> – you can name a person to use these rights for you if you die or cannot act. Email us the details.</li>
            <li><strong>Complain</strong> – write to us first. We will confirm we received it within 7 days and aim to resolve it within 30 days, and in any case within 90 days. If you are not satisfied, you can complain to the Data Protection Board of India.</li>
          </ul>
        </div>

        <div>
          <h2>10. Children</h2>
          <p>
            ExpenStream is for people aged 18 and over. Indian law treats anyone under 18 as a child and requires a parent’s
            verified consent, which we cannot check. Please do not use the app if you are under 18. If we learn that a
            child has an account, we will delete it.
          </p>
        </div>

        <div>
          <h2>11. Cookies and similar storage</h2>
          <p>
            We use one cookie to keep you signed in, plus two short-lived ones used only while you sign in with Google. They are needed for the app to work and are not used for tracking. The app
            also uses your browser’s storage (IndexedDB, local and session storage) for your data, preferences and the
            encryption key for the current session. We use no advertising cookies.
          </p>
        </div>

        <div>
          <h2>12. Changes</h2>
          <p>
            If we change this policy in a way that matters, we will tell you in the app before it applies and show the new
            date above. If you do not agree, you can export your data and delete your account.
          </p>
        </div>

        <div>
          <h2>13. Contact and grievances</h2>
          <p>
            Write to {LEGAL.operator} at{" "}
            <a href={`mailto:${LEGAL.email}`}>{LEGAL.email}</a>. Use the subject “Privacy” so it reaches us first.
          </p>
        </div>
      </section>
      </article>
    </div>
  );
}
