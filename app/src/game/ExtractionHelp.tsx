import { useRef } from "react";

export function ExtractionHelp() {
  const dialog=useRef<HTMLDialogElement>(null);
  const trigger=useRef<HTMLButtonElement>(null);
  return <><button ref={trigger} className="extraction-help" onClick={()=>dialog.current?.showModal()}>How to survive</button>
    <dialog ref={dialog} className="extraction-dialog" aria-labelledby="extraction-help-title" onClose={()=>trigger.current?.focus()}>
      <h2 id="extraction-help-title">How to survive</h2>
      <p>Explore up to three rooms, carry two relics and hold E or Extract beside the blue portal for two seconds. Walking and taking damage interrupt extraction.</p>
      <ul>
        <li><strong>Slime · 10 HP:</strong> patrols the central lower passage. Its next tile is marked. Wait or walk around it.</li>
        <li><strong>Spikes · 20 HP:</strong> the marked tile changes from Resting (−) to Warning (!) to Active (×). Step away during the warning.</li>
        <li><strong>Protection:</strong> environmental hits grant one second of protection. Room traps and curses still apply.</li>
        <li><strong>90 seconds:</strong> patrol and spike cycles speed up. At 30 seconds, head for the portal.</li>
      </ul>
      <p>Hazards pause inside chambers, dialogs and hidden tabs. The three-minute deadline continues. Reloading never applies offline damage. Older saved runs finish without these hazards.</p>
      <p>Browser-local practice only · demo gold has no cash value.</p>
      <button autoFocus className="extract-primary" onClick={()=>dialog.current?.close()}>Got it</button>
    </dialog>
  </>;
}
