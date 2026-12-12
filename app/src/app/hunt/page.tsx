import { Suspense } from "react";
import Link from "next/link";
import { HuntGame } from "@/game/HuntGame";

export default function LegacyHuntPage() {
  return <main className="quest-shell quest-shell-playing hunt-dashboard-shell">
    <Link href="/extraction/setup" className="legacy-hunt-return">← Play Extraction</Link>
    <Suspense fallback={<p>Loading Hunt…</p>}><HuntGame /></Suspense>
  </main>;
}
