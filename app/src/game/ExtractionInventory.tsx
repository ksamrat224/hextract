import { useRef } from "react";
import { ROOMS, type Item } from "./extraction-rules";

export function ExtractionInventory({ items }: { items: Item[] }) {
  const dialog=useRef<HTMLDialogElement>(null);
  const trigger=useRef<HTMLButtonElement>(null);
  return <>
    <button ref={trigger} onClick={()=>dialog.current?.showModal()}>Inventory · {items.length}/2</button>
    <dialog ref={dialog} className="extraction-dialog" aria-labelledby="extraction-inventory-title" onClose={()=>trigger.current?.focus()}>
      <h2 id="extraction-inventory-title">Carried relics · {items.length}/2</h2>
      <p>Only carried relics count when you reach the portal. Your run timer continues while viewing inventory.</p>
      {items.length ? <ul className="extraction-relic-list">{items.map(item=><li key={item.room}><span>{ROOMS[item.room].name}</span><strong>{item.value} gold</strong></li>)}</ul> : <p>No relics carried yet.</p>}
      <p className="extraction-total"><span>Carried demo gold</span><strong>{items.reduce((sum,item)=>sum+item.value,0)} gold</strong></p>
      <button autoFocus className="extract-primary" onClick={()=>dialog.current?.close()}>Back to exploring</button>
    </dialog>
  </>;
}
