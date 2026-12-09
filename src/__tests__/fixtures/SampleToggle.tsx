"use client";

/**
 * Test fixture for contractTooling.test.ts — not part of the app.
 *
 * The contract-test generator (scripts/gen-contract-test.js) is exercised on
 * this file so its tests don't depend on a product component that can change
 * or be deleted (they used to read components/ui/DataTableView.tsx). It holds
 * one of everything the generator detects: an export, an aria-label, a role,
 * a toggle state (aria-pressed), a live region, and a 44px touch target.
 */
export function SampleToggle({ on, onToggle }: { on: boolean; onToggle: () => void }) {
  return (
    <section role="region" aria-label="Sample toggle">
      <button type="button" className="min-h-11 px-3" aria-pressed={on} onClick={onToggle}>
        {on ? "Hide table" : "Show table"}
      </button>
      <p aria-live="polite">{on ? "Table shown" : "Table hidden"}</p>
    </section>
  );
}
