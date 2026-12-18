import type { MetadataRoute } from "next";
import { landingCanonical } from "@/lib/landing";

const base = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    ...["/", "/privacy", "/terms"].map((path) => ({ url: `${base}${path}` })),
    // The landing page: the bare domain when NEXT_PUBLIC_LANDING_HOST is set,
    // otherwise its review address on this host.
    { url: landingCanonical() },
  ];
}
