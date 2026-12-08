import { forwardRef, useImperativeHandle, useRef, useState } from "react";
import { ExtractionHelp } from "./ExtractionHelp";
import { ExtractionRecords } from "./ExtractionRecords";
import { dailySeed, utcDay, type RunMode } from "./extraction-challenge";
import type { RecordBook } from "./extraction-records";

export type MenuTab = "mode" | "records" | "help";
export type ExtractionMenuHandle = { open: (tab:MenuTab)=>void };
const tabs:MenuTab[]=["mode","records","help"];
const labels={mode:"Play mode",records:"Records",help:"How to survive"};
export const ExtractionMenu=forwardRef<ExtractionMenuHandle,{book:RecordBook;active:boolean;preparing:boolean;persistent:boolean;now:number;contextMode?:RunMode;contextDay?:string;chooseMode:(mode:RunMode)=>void}>(function ExtractionMenu({book,active,preparing,persistent,now,contextMode,contextDay,chooseMode},ref){
  const dialog=useRef<HTMLDialogElement>(null);
  const trigger=useRef<HTMLButtonElement>(null);
  const tabRefs=useRef<(HTMLButtonElement|null)[]>([]);
  const [tab,setTab]=useState<MenuTab>("mode");
  const day=utcDay(now);
  const open=(next:MenuTab)=>{
    setTab(next);dialog.current?.showModal();
    queueMicrotask(()=>tabRefs.current[tabs.indexOf(next)]?.focus());
  };
  useImperativeHandle(ref,()=>({open}));
  return <><button ref={trigger} className="extraction-help" disabled={!now} onClick={()=>open(active?"help":"mode")}>Run menu</button>
    <dialog ref={dialog} className="extraction-dialog extraction-recap-dialog extraction-menu" aria-labelledby="extraction-menu-title" onClose={()=>trigger.current?.focus()} onKeyDown={event=>{
      if(event.key!=="Tab") return;
      const nodes=[...event.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled),select:not(:disabled),summary,[tabindex="0"]')].filter(el=>el.getClientRects().length);
      if(event.shiftKey && document.activeElement===nodes[0]){event.preventDefault();nodes.at(-1)?.focus();}
      else if(!event.shiftKey && document.activeElement===nodes.at(-1)){event.preventDefault();nodes[0]?.focus();}
    }}>
      <header className="extraction-recap-header"><h2 id="extraction-menu-title">Run menu</h2><button aria-label="Close run menu" onClick={()=>dialog.current?.close()}>×</button></header>
      <div className="extraction-menu-tabs" role="tablist" aria-label="Run menu sections">{tabs.map((key,i)=><button key={key} ref={el=>{tabRefs.current[i]=el;}} id={`extraction-tab-${key}`} role="tab" aria-selected={tab===key} aria-controls={`extraction-panel-${key}`} tabIndex={tab===key?0:-1} onClick={()=>setTab(key)} onKeyDown={event=>{
        const index=event.key==="ArrowRight"?(i+1)%3:event.key==="ArrowLeft"?(i+2)%3:event.key==="Home"?0:event.key==="End"?2:-1;
        if(index>=0){event.preventDefault();setTab(tabs[index]);tabRefs.current[index]?.focus();}
      }}>{labels[key]}</button>)}</div>
      <div className="extraction-recap-body" role="tabpanel" id={`extraction-panel-${tab}`} aria-labelledby={`extraction-tab-${tab}`} tabIndex={0}>
        {tab==="help"?<ExtractionHelp/>:tab==="records"?<ExtractionRecords key={`${contextMode ?? book.selectedMode}:${contextDay ?? day}`} book={book} day={contextDay ?? day} initialMode={contextMode} persistent={persistent}/>:<>
          <h3>Choose your next run</h3><p>Mode selection does not start or replace a run. Close this menu and explicitly press Start run or Play again.</p>
          {active && <p role="status">Finish the current run before changing modes.</p>}
          <fieldset disabled={active||preparing}><legend>Next run mode</legend>
            <label className="extraction-mode-option"><input type="radio" name="extraction-mode" checked={book.selectedMode==="practice"} onChange={()=>chooseMode("practice")}/><span><strong>Practice</strong><small>Fresh browser-random loot each run.</small></span></label>
            <label className="extraction-mode-option"><input type="radio" name="extraction-mode" checked={book.selectedMode==="daily"} onChange={()=>chooseMode("daily")}/><span><strong>Daily Challenge</strong><small>Same room loot for {day} UTC. Unlimited retries.</small></span></label>
          </fieldset>
          <p className="extraction-seed">Today’s seed: {dailySeed(day)}</p>
          <p>The public seed fixes each room’s loot independently of opening order. It is not secret, VRF or proof of fairness. Hazard timing and dialog pauses follow Practice rules. Active runs retain their starting UTC date.</p>
          <p>Personal scores stay in this browser. No wallet or official competition is required.</p>
          <button className="extract-primary" onClick={()=>dialog.current?.close()}>Back to game</button>
        </>}
      </div>
    </dialog>
  </>;
});
