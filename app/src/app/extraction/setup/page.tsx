"use client";
import { useState } from "react";
import Link from "next/link";
import "../extraction.css";

const devnetEnabled = process.env.NEXT_PUBLIC_STAKED_EXTRACTION_V2_ENABLED === "true";
export default function ExtractionSetup() {
  const [mode,setMode] = useState<"practice"|"devnet">("practice");
  return <main className="extraction-shell extraction-setup">
    <Link href="/" className="extraction-back">← Back</Link>
    <section className="extraction-panel" aria-labelledby="extraction-setup-title">
      <p className="extraction-kicker">HEXTRACT · SIX CHAMBERS · ONE PORTAL</p>
      <h1 id="extraction-setup-title">Choose your way in</h1>
      <p>Stake once, choose up to three rooms, carry two relics, and extract when you’re ready. There is no run countdown. Hazards, timing challenges and the two-second portal hold still matter.</p>
      <div className="extraction-setup-modes" role="group" aria-label="Game mode">
        <button type="button" aria-pressed={mode==="practice"} onClick={()=>setMode("practice")}>Free Practice</button>
        <button type="button" aria-pressed={mode==="devnet"} onClick={()=>setMode("devnet")}>Devnet</button>
      </div>
      {mode==="practice" ? <><p>Use resettable simulated credits and browser randomness. No wallet or transaction is needed.</p><Link className="extraction-back extraction-setup-primary" href="/extraction/v2">Continue to Practice →</Link><Link href="/extraction" className="extraction-back">Continue an earlier timed Practice run</Link></>
      : <><p>Devnet runs use fictional demo credits, a wallet approval to prepare, MagicBlock VRF for room loot, and a confirmed collection receipt. SOL pays network fees only.</p>{devnetEnabled ? <Link className="extraction-back extraction-setup-primary" href="/extraction/staked">Continue to Devnet →</Link> : <p role="status" className="extraction-warning">A limited live Devnet run has passed. New runs remain disabled here until the remaining wallet checks are complete. Existing Hunt and competition runs remain recoverable.</p>}</>}
      <details className="extraction-payout-rules"><summary>Gold-to-return rules</summary><p>0 gold, death or forfeit: 0× · 1–49: 0.25× · 50–119: 0.5× · 120–199: 0.75× · 200–299: 1× · 300–349: 1.25× · 350–390: 1.5×. Total return includes the stake and is floored to cents. Results depend on route and survival choices; there is no fixed expected return.</p></details>
      <Link href="/hunt" className="extraction-back">Open legacy Hunt and recovery</Link>
    </section>
  </main>;
}
