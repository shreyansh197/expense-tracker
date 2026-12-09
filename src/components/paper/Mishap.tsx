import type { ReactNode } from "react";
import { NoticePage, noticeButton } from "./NoticePage";

/**
 * The page for when something went wrong: a receipt torn off short.
 * Used by the error page, the not-found page and the error boundary, so a
 * failure looks like part of the same app rather than a different one.
 */
export function Mishap({ kicker, title, children, actions }: { kicker: string; title: string; children: ReactNode; actions: ReactNode }) {
  return (
    <NoticePage art="torn" kicker={kicker} title={title} actions={actions}>
      {children}
    </NoticePage>
  );
}

/** A button-shaped link or button, in the two weights the app uses. */
export const mishapButton = noticeButton;
