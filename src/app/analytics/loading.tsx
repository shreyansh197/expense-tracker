import { PaperLoading } from "@/components/paper/PaperLoading";

/** Month loads onto paper, not the old grey skeleton. */
export default function AnalyticsLoading() {
  return <PaperLoading label="Loading your month" />;
}
