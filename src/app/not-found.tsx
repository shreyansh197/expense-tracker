import Link from "next/link";
import { Mishap, mishapButton } from "@/components/paper/Mishap";

export default function NotFound() {
  return (
    <Mishap
      kicker="404"
      title="Nothing here."
      actions={
        <Link href="/" style={mishapButton(true)}>
          Go to Today
        </Link>
      }
    >
      This page doesn&apos;t exist, or it moved when the app was redesigned.
    </Mishap>
  );
}
