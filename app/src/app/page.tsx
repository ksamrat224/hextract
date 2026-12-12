"use client";
import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { HuntGame } from "@/game/HuntGame";
export default function Home() {
  const [playing, setPlaying] = useState(false);
  return (
    <main
      className={`quest-shell ${
        playing
          ? "quest-shell-playing hunt-dashboard-shell"
          : "quest-shell-welcome"
      }`}
    >
      {!playing && (
        <header className="quest-brand">
          <span>
            <Image
              src="/brand/hextract.png"
              alt=""
              width={36}
              height={36}
              priority
            />
            <b>
              HEXTRACT
            </b>
          </span>
          <span className="q-brand-note">SIX CHAMBERS. ONE WAY OUT.</span>
        </header>
      )}
      {playing ? (
        <HuntGame />
      ) : (
        <section className="quest-welcome" aria-labelledby="welcome-title">
          <Image
            className="quest-hero"
            src="/brand/pixel-hero.png"
            alt=""
            fill
            sizes="100vw"
            priority
          />
          <div className="quest-welcome-copy">
            <p className="q-eyebrow">LOCAL PRACTICE · NO WALLET NEEDED</p>
            <h1 id="welcome-title">
              Enter the vault.
              <br />
              <em>Make it out.</em>
            </h1>
            <p>
              Explore six chambers, carry your best two relics, and reach the portal before time runs out.
            </p>
            <div className="quest-play-actions">
            <Link href="/extraction" className="q-button quest-primary-entry">
              Play Extraction Practice
              <svg
                aria-hidden="true"
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.75"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M5 12h14m-6-6 6 6-6 6" />
              </svg>
            </Link>
            <button className="quest-secondary-entry" onClick={() => setPlaying(true)}>
              Play Hunt
            </button>
            </div>
            <span className="q-demo">LOCAL DEMO GOLD · NO CASH VALUE</span>
            <Link href="/recovery">Recover an earlier V3 run ↗</Link>
          </div>
        </section>
      )}
    </main>
  );
}
