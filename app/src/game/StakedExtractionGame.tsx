"use client";
import Link from "next/link";
import { useAnchorWallet } from "@solana/wallet-adapter-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { PublicKey } from "@solana/web3.js";
import { HuntWalletCard } from "./HuntWalletCard";
import { PhaserBoard } from "./PhaserBoard";
import { INITIAL_DEMO, distance, type Direction } from "./model";
import { CHAMBERS } from "./extraction-chambers";
import { EXTRACTION_PORTAL, ROOMS } from "./extraction-rules";
import { QUESTS } from "./hunt-rules";
import { base, buildGameSession, clearPendingSubmission, isGameSessionReady, pendingSubmission, revokeGameSession, submissionStatus, submit, type GameSession } from "../lib/chain";
import { readPlayer } from "../lib/hunt-chain";
import { buildStakedPreparation, clearStakedCommit, clearStakedSession, collectStaked, finishStakedDelegation, markStakedSessionEnding, readStakedRun, readStakedSession, requestStakedLoot, saveStakedSession, stakedAction, stakedCommitPending, stakedExtractionEnabled, stakedSession, submitStakedPreparation, tokenForStakedSigner, verifyStakedProof, walletStakedTerminal, type StakedCommand, type StakedSnapshot } from "../lib/staked-extraction-chain";

const money=(cents:number)=>`$${(cents/100).toFixed(2)}`;
const terminal=(phase:string)=>["extracted","dead","forfeited","cancelled"].includes(phase);

export function StakedExtractionGame(){
  const wallet=useAnchorWallet();
  return <StakedExtractionRuntime key={wallet?.publicKey.toBase58()??"disconnected"} wallet={wallet}/>;
}
function StakedExtractionRuntime({wallet}:{wallet:ReturnType<typeof useAnchorWallet>}){
  const [snapshot,setSnapshot]=useState<StakedSnapshot|null>(null),[balance,setBalance]=useState<number|null>(null),[stake,setStake]=useState(500);
  const [legacyBlocked,setLegacyBlocked]=useState(false);
  const [busy,setBusy]=useState(false),[message,setMessage]=useState(""),[error,setError]=useState(""),[uncertain,setUncertain]=useState(false);
  const [session,setSession]=useState<GameSession|null>(null),[encounter,setEncounter]=useState<number|null>(null),[challenge,setChallenge]=useState(false),[now,setNow]=useState(0),[proof,setProof]=useState<boolean|null>(null);
  const [history,setHistory]=useState<{index:number;banked:number;payout:number;address:string}[]>([]),[historyLoading,setHistoryLoading]=useState(false);
  const [holding,setHolding]=useState(false),[holdReady,setHoldReady]=useState(false);
  const dialog=useRef<HTMLDialogElement>(null),trigger=useRef<HTMLElement|null>(null),holdTimer=useRef<ReturnType<typeof setTimeout>|null>(null);
  const holdState=useRef<{pressed:boolean;started:number;begin:Promise<unknown>|null}>({pressed:false,started:0,begin:null});
  const snapshotRef=useRef<StakedSnapshot|null>(null);
  const preparedSession=useRef<Awaited<ReturnType<typeof buildGameSession>>|null>(null);
  const activeKey=useRef(wallet?.publicKey.toBase58()??""),refreshNumber=useRef(0),working=useRef(false);
  const newEntryRequested=useRef(false);
  const address=wallet?.publicKey.toBase58()??"";
  useEffect(()=>{activeKey.current=address;return()=>{activeKey.current="";if(holdTimer.current)clearTimeout(holdTimer.current);};},[address]);
  const guard=()=>{if(activeKey.current!==address)throw new Error("Wallet changed. Recover with the original wallet.");};
  const refresh=useCallback(async()=>{
    if(!wallet||!stakedExtractionEnabled)return;
    const serial=++refreshNumber.current, identity=wallet.publicKey.toBase58();
    const player=await readPlayer(wallet);
    let next:StakedSnapshot|null=null;
    if(player?.active){newEntryRequested.current=false;next=await readStakedRun(wallet,player.activeIndex.toNumber());
      if(!next&&snapshotRef.current?.state.index.toNumber()===player.activeIndex.toNumber()&&stakedCommitPending(wallet.publicKey,player.activeIndex.toNumber()))next=snapshotRef.current;
    }
    else if(!newEntryRequested.current){
      try { const saved=localStorage.getItem(`hextract:staked:last:${identity}`); if(saved&&/^\d+$/.test(saved))next=await readStakedRun(wallet,Number(saved)); } catch { /* local history is optional */ }
    }
    if(serial!==refreshNumber.current||activeKey.current!==identity)return;
    if(player?.active&&next)try{localStorage.setItem(`hextract:staked:last:${identity}`,String(next.state.index.toNumber()));}catch{ /* public history is optional */ }
    setLegacyBlocked(!!player?.active&&!next);
    setBalance(player?.balance.toNumber()??null);snapshotRef.current=next;setSnapshot(next);setUncertain(!!pendingSubmission(wallet.publicKey));
    if(next?.receipt)setProof(await verifyStakedProof(next));
  },[wallet]);
  useEffect(()=>{let cancelled=false;const start=setTimeout(()=>{refresh().catch(e=>{if(!cancelled)setError(String(e));});},0);const timer=setInterval(()=>{if(!working.current)refresh().catch(()=>{});},snapshot?.phase==="pendingLoot"?1500:5000);return()=>{cancelled=true;clearTimeout(start);clearInterval(timer);};},[refresh,snapshot?.phase]);
  useEffect(()=>{const t=setInterval(()=>setNow(Date.now()),250);return()=>clearInterval(t);},[]);
  const run=async(label:string,operation:()=>Promise<unknown>)=>{
    if(working.current||!wallet)return;
    working.current=true;setBusy(true);setError("");setMessage(label);
    try{await operation();guard();await refresh();setMessage(`${label} confirmed.`);return true;}
    catch(e){setError(e instanceof Error?e.message:String(e));await refresh().catch(()=>{});return false;}
    finally{working.current=false;setBusy(false);}
  };
  const reconcile=()=>run("Recovering signed transaction",async()=>{
    if(!wallet)return;const pending=pendingSubmission(wallet.publicKey);if(!pending){await refresh();return;}
    const status=await submissionStatus(pending);
    if(status==="pending")throw new Error(`Transaction ${pending.signature} is still unresolved. Recover again; no action was replayed.`);
    if(status==="rejected"&&snapshotRef.current)clearStakedCommit(wallet.publicKey,snapshotRef.current.state.index.toNumber(),pending.signature);
    clearPendingSubmission(wallet.publicKey);
  });
  const loadHistory=async()=>{
    if(!wallet)return;setHistoryLoading(true);
    try{const player=await readPlayer(wallet);if(!player)return;const next=player.nextIndex.toNumber(),start=Math.max(0,next-12);
      const rows=await Promise.all(Array.from({length:next-start},(_,offset)=>start+offset).map(async index=>{
        try{const row=await readStakedRun(wallet,index);return row?.receipt&&await verifyStakedProof(row)?{index,banked:row.receipt.banked,payout:row.receipt.payout.toNumber(),address:row.address.toBase58()}:null;}catch{return null;}
      }));setHistory(rows.filter((row):row is NonNullable<typeof row>=>!!row).reverse());
    }finally{setHistoryLoading(false);}
  };
  const prepare=()=>run("Preparing stake, session and delegation",async()=>{
    if(!wallet)return;
    if(pendingSubmission(wallet.publicKey))throw new Error("Recover the existing signed transaction before preparing another run.");
    const built=await buildStakedPreparation(wallet,stake);
    preparedSession.current=built.sessionBuild;
    setMessage("Approval 1: stake, session and delegation. A second approval is needed only if the measured transaction does not fit.");
    await submitStakedPreparation(wallet,built,guard);setSession(built.session);saveStakedSession(wallet,built.index,built.session);preparedSession.current=null;
  });
  const renew=()=>run("Authorizing gameplay session",async()=>{
    if(!wallet||!snapshot)return;
    if(readStakedSession(wallet,snapshot.state.index.toNumber())?.ending)throw new Error("Finish closing the previous session token before authorizing another session.");
    const built=preparedSession.current&&await isGameSessionReady(wallet,preparedSession.current.session)?preparedSession.current:await buildGameSession(wallet);
    preparedSession.current=built;
    if(!await isGameSessionReady(wallet,built.session))await submit(base,wallet,built.transaction,[built.session.signer],guard);
    await stakedSession(wallet,snapshot,built.session,guard);setSession(built.session);saveStakedSession(wallet,snapshot.state.index.toNumber(),built.session);preparedSession.current=null;
  });
  const revoke=()=>run("Ending gameplay session",async()=>{
    if(!wallet||!snapshot)return;
    const index=snapshot.state.index.toNumber(),saved=readStakedSession(wallet,index);
    const signer=!snapshot.state.sessionSigner.equals(PublicKey.default)?snapshot.state.sessionSigner:saved?new PublicKey(saved.signer):null;
    if(!signer)return;
    const token=await tokenForStakedSigner(wallet,signer);
    markStakedSessionEnding(wallet,index,signer,token,snapshot.state.sessionExpires.toNumber());
    setSession(null);
    if(!snapshot.state.sessionSigner.equals(PublicKey.default))await stakedSession(wallet,snapshot,null,guard);
    setMessage("Run authorization removed. Closing the base token separately…");
    if(await base.getAccountInfo(token))await revokeGameSession(wallet,token,guard);
    clearStakedSession(wallet,index);
  });
  const action=(command:StakedCommand,label:string)=>run(label,async()=>{
    const current=snapshotRef.current;
    if(!wallet||!current)return;
    const liveSession=session&&session.expiresAt>Math.floor(Date.now()/1000)?session:undefined;
    await stakedAction(wallet,current,command,liveSession,guard);
  });
  const openLoot=()=>run("Requesting authenticated room loot",async()=>{
    const current=snapshotRef.current;
    if(!wallet||!current)return;
    const liveSession=session&&session.expiresAt>Math.floor(Date.now()/1000)?session:undefined;
    await requestStakedLoot(wallet,current,liveSession,guard);setEncounter(null);setChallenge(false);
  });
  const move=(direction:Direction)=>{if(busy||encounter!==null||!snapshot||snapshot.phase!=="active")return;action({move:{path:[direction]}},"Moving");};
  const s=snapshot?.state,chamber=s&&s.chamber!==255?CHAMBERS[s.chamber]:undefined;
  const savedSession=wallet&&s?readStakedSession(wallet,s.index.toNumber()):null;
  const nearby=s&&!chamber?QUESTS.find(q=>distance(s,q)<=1&&!(s.opened&(1<<q.id))):undefined;
  const atEncounter=!!s&&!!chamber&&distance(s,chamber.encounter)<=1&&!(s.opened&(1<<chamber.id));
  const atReturn=!!s&&!!chamber&&distance(s,chamber.entrance)<=1;
  const atPortal=!!s&&!chamber&&distance(s,EXTRACTION_PORTAL)<=1;
  const interact=()=>{if(busy||!snapshot||snapshot.phase!=="active"||encounter!==null)return;
    if(atReturn)action({leave:{}},"Returning to arena");
    else if(atEncounter){trigger.current=document.activeElement as HTMLElement;setEncounter(chamber!.id);}
    else if(nearby)action({enter:{room:nearby.id}},"Entering chamber");
  };
  useEffect(()=>{if(encounter!==null&&!dialog.current?.open){dialog.current?.showModal();setTimeout(()=>dialog.current?.querySelector<HTMLButtonElement>("button")?.focus(),0);}else if(encounter===null&&dialog.current?.open){dialog.current.close();trigger.current?.focus();}},[encounter]);
  const startHold=()=>{if(!snapshot||!atPortal||busy||holdState.current.pressed)return;
    holdState.current.pressed=true;holdState.current.started=Date.now();setHolding(true);setHoldReady(false);
    holdState.current.begin=snapshotRef.current?.state.extractStarted.isZero()===false?Promise.resolve():action({beginExtract:{}},"Beginning portal extraction");
    holdTimer.current=setTimeout(()=>{if(holdState.current.pressed)setHoldReady(true);},2000);
  };
  const stopHold=async()=>{if(!holdState.current.pressed)return;
    const elapsed=Date.now()-holdState.current.started;holdState.current.pressed=false;
    if(holdTimer.current)clearTimeout(holdTimer.current);holdTimer.current=null;setHolding(false);setHoldReady(false);
    await holdState.current.begin;
    const current=snapshotRef.current;
    if(!current||current.phase!=="active"||current.state.extractStarted.isZero())return;
    await action(elapsed>=2000?{finishExtract:{}}:{cancelExtract:{}},elapsed>=2000?"Freezing extracted gold":"Interrupting extraction");
  };
  if(!stakedExtractionEnabled)return <main className="extraction-shell"><Link href="/extraction/setup" className="extraction-back">← Setup</Link><h1>Devnet Extraction is awaiting verification</h1><p>New V2 runs are disabled. Use Practice or recover an existing Hunt or competition entry.</p></main>;
  const board={...INITIAL_DEMO,x:s?.x??1,y:s?.y??1,hp:s?.hp??100,opened:s?.opened??0,secondsLeft:180,outcome:s&&terminal(snapshot!.phase)?"escaped" as const:"active" as const};
  return <main className="extraction-shell extraction-competition extraction-staked" aria-busy={busy}>
    <header className="extraction-header"><div><span className="extraction-kicker">HEXTRACT · DEVNET · FICTIONAL DEMO CREDITS</span><h1>Staked Extraction</h1></div><Link href="/extraction/setup" className="extraction-back">← Setup</Link></header>
    <div className="extraction-intro"><span>Wallet-staked run · MagicBlock room VRF · no run countdown</span><HuntWalletCard/></div>
    {error&&<p role="alert" className="extraction-warning">{error}</p>}{message&&<p role="status">{message}</p>}
    <section className="extraction-stats" aria-label="Run status"><div><span>Balance · demo credits</span><strong>{balance===null?"—":money(balance)}</strong></div><div><span>Stake</span><strong>{s?money(s.stake.toNumber()):money(stake)}</strong></div><div><span>Health</span><strong>{s?.hp??100} / 100</strong></div><div><span>Carried</span><strong>{s?.items.filter(i=>i.room!==255).reduce((n,i)=>n+i.value,0)??0} gold</strong></div></section>
    <div className="extraction-layout"><section className="extraction-board"><PhaserBoard atmosphere state={board} onMove={move} onInteract={interact} wagerMode questMode portal={chamber?undefined:EXTRACTION_PORTAL} chamber={chamber} gatePhase="exploring" gateIndex={nearby?.id??255}/></section>
      <aside className="extraction-panel">
        {!wallet?<><h2>Connect for Devnet</h2><p>Choose a wallet to stake fictional demo credits. SOL pays only Devnet fees and rent.</p></>:
        uncertain?<><h2>Transaction needs recovery</h2><p>A signed transaction has an uncertain confirmation. Reconcile its original signature before any new action.</p><button className="extract-primary" disabled={busy} onClick={reconcile}>Recover signed transaction</button></>:
        !s?legacyBlocked?<><h2>Recover your active Hunt</h2><p>The shared demo-credit ledger has an unresolved legacy Hunt. Collect or cancel it before starting Extraction.</p><Link href="/hunt" className="extraction-back">Open legacy Hunt recovery →</Link></>:<><h2>Prepare a run</h2><p>Choose $1–$100 in demo credits. Your wallet approves preparation, then your short-lived session signs gameplay actions.</p><label className="extraction-stake-label">Stake · demo credits<input type="number" min="1" max="100" step="0.01" value={(stake/100).toFixed(2)} onChange={e=>setStake(Math.round(Number(e.target.value)*100))}/></label><details className="extraction-payout-rules"><summary>Gold-to-return rules</summary><p>0 gold, death or forfeit: 0× · 1–49: 0.25× · 50–119: 0.5× · 120–199: 0.75× · 200–299: 1× · 300–349: 1.25× · 350–390: 1.5×. Returns include the stake and floor to cents. Route and survival choices affect your result.</p></details><button className="extract-primary" disabled={busy||stake<100||stake>10_000||balance!==null&&stake>balance} onClick={prepare}>Prepare stake and session</button></>:
        terminal(snapshot!.phase)?<><h2>{snapshot!.phase==="extracted"?"Loot secured":snapshot!.phase==="cancelled"?"Stake refunded":"Run ended"}</h2><p>{s.banked} gold banked · total return {money(s.payout.toNumber())} · net {money(s.payout.toNumber()-s.stake.toNumber())}</p><p>Run {s.index.toNumber()} · {s.outcomeCount} / 3 rooms</p>{snapshot?.delegated&&wallet&&stakedCommitPending(wallet.publicKey,s.index.toNumber())&&<p role="status">Commit confirmed; waiting for the run to return to Solana. Recheck without signing again.</p>}<button className="extract-primary" disabled={busy||!!snapshot?.receipt} onClick={()=>run("Reconciling and collecting result",async()=>{if(wallet&&snapshot)await collectStaked(wallet,snapshot,guard);})}>{snapshot?.receipt?"Receipt confirmed":snapshot?.delegated?wallet&&stakedCommitPending(wallet.publicKey,s.index.toNumber())?"Recheck commit":"Commit result":"Collect demo credits"}</button>{snapshot?.receipt&&<><p>Confirmed balance: {balance===null?"—":money(balance)}</p><p>Proof: {proof===true?"Verified":proof===false?"Could not verify":"Checking…"}</p><a href={`https://explorer.solana.com/address/${snapshot.address.toBase58()}?cluster=devnet`} target="_blank" rel="noopener noreferrer">View Devnet run ↗</a><button onClick={()=>{newEntryRequested.current=true;snapshotRef.current=null;setSnapshot(null);}}>Prepare another run</button><button disabled={historyLoading} onClick={loadHistory}>{historyLoading?"Loading receipts…":"View personal receipt history"}</button>{history.length>0&&<ol>{history.map(row=><li key={row.index}>Run {row.index}: {row.banked} gold · {money(row.payout)} <a href={`https://explorer.solana.com/address/${row.address}?cluster=devnet`} target="_blank" rel="noopener noreferrer">Receipt ↗</a></li>)}</ol>}</>}</>:
        snapshot!.phase==="prepared"?<><h2>Ready to begin</h2><p>Your stake is reserved. Start begins the run; cancellation refunds only before Start.</p>{!snapshot!.delegated?<button className="extract-primary" disabled={busy} onClick={()=>run("Completing delegation",async()=>{if(wallet&&snapshot){await finishStakedDelegation(wallet,snapshot,guard);if(preparedSession.current&&await isGameSessionReady(wallet,preparedSession.current.session)){setSession(preparedSession.current.session);saveStakedSession(wallet,snapshot.state.index.toNumber(),preparedSession.current.session);preparedSession.current=null;}}})}>Complete delegation</button>:<button className="extract-primary" disabled={busy} onClick={()=>action({start:{}},"Starting run")}>Start run</button>}<button disabled={busy} onClick={()=>run("Cancelling prepared run",async()=>{if(wallet&&snapshot)await walletStakedTerminal(wallet,snapshot,"cancel",guard);})}>Cancel for full refund</button></>:
        snapshot!.phase==="pendingLoot"?<><h2>Waiting for room loot</h2><p>The authenticated VRF request is pending. This room cannot be rerolled. Movement and hazards are paused until the same callback resolves.</p><button disabled={busy} onClick={()=>refresh()}>Recover pending request</button><button disabled={busy} onClick={()=>run("Forfeiting pending run",async()=>{if(wallet&&snapshot)await walletStakedTerminal(wallet,snapshot,"forfeit",guard);})}>Forfeit run</button></>:
        s.offer.room!==255?<><h2>Inventory full</h2><p>{ROOMS[s.offer.room].name} relic: {s.offer.value} gold. Carry only two.</p><div className="extraction-actions">{s.items.map((item,i)=><button key={i} disabled={busy} onClick={()=>action({chooseItem:{slot:i}},`Replacing ${ROOMS[item.room].name}`)}>Replace {ROOMS[item.room].name} · {item.value} gold</button>)}<button disabled={busy} onClick={()=>action({chooseItem:{slot:255}},"Leaving offered relic")}>Leave relic</button></div></>:
        <><h2>{chamber?ROOMS[chamber.id].name:nearby?ROOMS[nearby.id].name:atPortal?"Extraction portal":"Explore the vault"}</h2><p>{atReturn?"Return to the arena.":atEncounter?ROOMS[chamber!.id].hint:atPortal?"Hold Extract for two seconds to freeze your carried gold.":nearby?"Enter this chamber to inspect its encounter.":"Move to a door or portal. Up to three distinct rooms may be opened."}</p><p>Rooms opened: {s.outcomeCount} / 3 · {s.cursed?"Cursed: next encounter costs 15 HP.":"No active curse."}</p>{atReturn?<button className="extract-primary" disabled={busy} onClick={interact}>Return to arena</button>:atEncounter?<button className="extract-primary" disabled={busy} onClick={interact}>Inspect encounter</button>:nearby?<button className="extract-primary" disabled={busy} onClick={interact}>Enter chamber</button>:null}{atPortal&&<button className="extract-primary extraction-hold" disabled={busy&&!holding} onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);startHold();}} onPointerUp={stopHold} onPointerCancel={stopHold} onLostPointerCapture={stopHold} onKeyDown={e=>{if((e.key===" "||e.key==="Enter")&&!e.repeat){e.preventDefault();startHold();}}} onKeyUp={e=>{if(e.key===" "||e.key==="Enter"){e.preventDefault();stopHold();}}} onBlur={stopHold}>{holding?holdReady?"Release to extract":"Keep holding…":"Hold to extract"}</button>}<button disabled={busy} onClick={()=>run("Forfeiting run",async()=>{if(wallet&&snapshot)await walletStakedTerminal(wallet,snapshot,"forfeit",guard);})}>Forfeit run</button></>}
        {s&&!terminal(snapshot!.phase)&&<div className="extraction-session-actions"><p>Session: {savedSession?.ending?"Run authorization removed; token closure pending":session&&session.expiresAt>now/1000?"Ready on this device":s.sessionSigner.equals(PublicKey.default)?"None":"Reauthorize after reload"}</p><button disabled={busy||!!savedSession?.ending} onClick={renew}>Authorize session</button><button disabled={busy||(s.sessionSigner.equals(PublicKey.default)&&!savedSession?.ending)} onClick={revoke}>{savedSession?.ending?"Finish token closure":"End gameplay session"}</button></div>}
      </aside></div>
    <dialog ref={dialog} className="extraction-dialog" aria-labelledby="staked-encounter-title" onCancel={e=>{e.preventDefault();setEncounter(null);setChallenge(false);}}>
      {encounter!==null&&<><h2 id="staked-encounter-title">{ROOMS[encounter].name}</h2><p>{ROOMS[encounter].hint}</p><p>Loot is determined by authenticated VRF after you commit. The two-item limit still applies.</p><div className="extraction-actions">{challenge?<button className="extract-primary" disabled={busy} onClick={()=>{setEncounter(null);setChallenge(false);openLoot();}}>Stop challenge · open</button>:encounter===1||encounter===5?<button className="extract-primary" disabled={busy} onClick={async()=>{if(await action({beginChallenge:{}},"Beginning challenge"))setChallenge(true);}}>Start timing challenge</button>:encounter===2?<><button className="extract-primary" disabled={busy} onClick={()=>{setEncounter(null);action({open:{heal:true}},"Healing in chamber");}}>Heal 30 HP</button><button disabled={busy} onClick={openLoot}>Take relic</button></>:<button className="extract-primary" disabled={busy} onClick={openLoot}>Open room</button>}<button disabled={busy} onClick={()=>{setEncounter(null);setChallenge(false);}}>Leave room</button></div></>}
    </dialog>
  </main>;
}
