/** Bounded, recoverable V2 Devnet smoke run. Public evidence only; no key is written. */
import { SystemProgram, Transaction } from "@solana/web3.js";
import { base, resolveEr, submit } from "../src/lib/chain";
import { readPlayer } from "../src/lib/hunt-chain";
import { buildStakedPreparation, collectStaked, readStakedRun, requestStakedLoot, stakedAction, submitStakedPreparation, verifyStakedProof } from "../src/lib/staked-extraction-chain";
import { CHAMBERS } from "../src/game/extraction-chambers";
import { EXTRACTION_PORTAL } from "../src/game/extraction-rules";
import { QUESTS } from "../src/game/hunt-rules";
import { MAP } from "../src/game/model";
import { assertDevnet, existingSigner, ReleaseJournal, testSigner, walletFor } from "./extraction-live-support";
import { verifyRuntimeBinary } from "./hunt-release";

const pause=(ms:number)=>new Promise(resolve=>setTimeout(resolve,ms));
const tag="v2-live-20261212-01";
const roomId=0;
const directory="../docs/evidence/staked-extraction-v2-20261212";
const terminal=(phase:string)=>["extracted","dead","forfeited","cancelled"].includes(phase);

function route(map:readonly string[],from:{x:number;y:number},to:{x:number;y:number}){
  const queue:[number,number,number[]][]=[[from.x,from.y,[]]];
  const seen=new Set([`${from.x},${from.y}`]);
  for(let i=0;i<queue.length;i++){
    const [x,y,path]=queue[i];
    if(x===to.x&&y===to.y)return path;
    for(const [direction,dx,dy] of [[0,0,-1],[1,1,0],[2,0,1],[3,-1,0]]){
      const nx=x+dx,ny=y+dy,key=`${nx},${ny}`;
      if(map[ny]?.[nx]!=="."||seen.has(key))continue;
      seen.add(key);queue.push([nx,ny,[...path,direction]]);
    }
  }
  throw new Error(`No legal route to ${to.x},${to.y}`);
}
async function main(){
  assertDevnet();
  if(process.env.NEXT_PUBLIC_STAKED_EXTRACTION_V2_ENABLED!=="true")throw new Error("Set the isolated V2 Node flag explicitly");
  const payer=existingSigner(),key=testSigner(payer,tag),wallet=walletFor(key),payerWallet=walletFor(payer);
  // The 3.110509875 SOL upload buffer already consumed part of the approved 3.6 SOL ceiling.
  // This independent ceiling leaves more than 0.03 SOL unspent even at its maximum.
  const journal=new ReleaseJournal(directory,450_000_000),release=journal.acquire();
  let label="read-only";
  const restore=journal.installTransport(()=>label);
  const note=(event:string,extra:Record<string,unknown>={})=>journal.note({event,wallet:wallet.publicKey.toBase58(),...extra});
  const state=async()=>{
    const player=await readPlayer(wallet);
    if(!player)throw new Error("Player account not initialized");
    const snapshot=await readStakedRun(wallet,player.active?player.activeIndex.toNumber():player.nextIndex.toNumber()-1);
    if(!snapshot)throw new Error("Existing V2 run not visible; reconcile the submitted signature");
    return snapshot;
  };
  const step=async(name:string,fn:()=>Promise<unknown>)=>{
    label=name;note("before-action",{name});
    const result=await fn();
    await journal.reconcile();
    note("after-action",{name,result:typeof result==="string"?result:null});
    return result;
  };
  const action=async(command:Parameters<typeof stakedAction>[2])=>step(`action:${Object.keys(command)[0]}`,async()=>stakedAction(wallet,await state(),command,session));
  let session:Awaited<ReturnType<typeof buildStakedPreparation>>["session"];
  async function walkTo(target:{x:number;y:number}){
    for(let count=0;count<40;count++){
      const s=await state();
      if(s.phase!=="active")throw new Error(`Run stopped while walking: ${s.phase}`);
      if(s.state.x===target.x&&s.state.y===target.y)return;
      const map=s.state.chamber===255?MAP:CHAMBERS[s.state.chamber].map;
      const path=route(map,{x:s.state.x,y:s.state.y},target);
      await pause(1100);
      await action({move:{path:path.slice(0,4)}});
    }
    throw new Error("Bounded route limit reached; inspect the same run");
  }
  try{
    await journal.reconcile();
    const binary=await verifyRuntimeBinary(base);
    note("base-binary",binary);
    const initial=await readPlayer(wallet);
    if(process.argv.includes("--recover")){
      if(!initial)throw new Error("No V2 player to recover");
      const index=initial.active?initial.activeIndex.toNumber():initial.nextIndex.toNumber()-1;
      const existing=await readStakedRun(wallet,index);
      if(!existing)throw new Error("No V2 run at the shared ledger index");
      note("recover-state",{run:existing.address.toBase58(),phase:existing.phase,delegated:existing.delegated,receipt:!!existing.receipt});
      if(existing.delegated||!terminal(existing.phase))throw new Error("Existing run is not committed and terminal; inspect before acting");
      if(!await verifyStakedProof(existing))throw new Error("Committed proof did not verify");
      if(!process.argv.includes("--send")){
        console.log("V2_RECOVERY_REVIEW",JSON.stringify({run:existing.address.toBase58(),phase:existing.phase,delegated:existing.delegated,receipt:!!existing.receipt,priorCollection:journal.data.transactions.filter(t=>t.label==="collect").map(t=>({signature:t.signature,status:t.status})),nextAction:existing.receipt?"sweep":"collect original run then sweep"}));
        return;
      }
      if(!existing.receipt){
        const prior=journal.data.transactions.filter(t=>t.label==="collect");
        if(prior.some(t=>t.status==="pending"||t.status==="confirmed"))throw new Error("Existing collection identity is not proven rejected");
        await step("collect",()=>collectStaked(wallet,existing));
      }
      const confirmed=await readStakedRun(wallet,index),player=await readPlayer(wallet);
      if(!confirmed?.receipt||!confirmed.ticket?.settled||!player||player.active||!await verifyStakedProof(confirmed))throw new Error("Receipt and shared ledger did not confirm");
      note("confirmed-receipt",{run:confirmed.address.toBase58(),gold:confirmed.receipt.banked,payoutCents:confirmed.receipt.payout.toString(),balanceCents:player.balance.toString()});
      const liquid=await base.getBalance(wallet.publicKey);
      if(liquid>2_000_000)await step("sweep",()=>submit(base,wallet,new Transaction().add(SystemProgram.transfer({fromPubkey:wallet.publicKey,toPubkey:payer.publicKey,lamports:liquid-1_000_000}))));
      console.log("V2_LIVE_RECOVERED",JSON.stringify({wallet:wallet.publicKey.toBase58(),run:confirmed.address.toBase58(),index,rules:confirmed.state.rules,gold:confirmed.receipt.banked,payoutCents:confirmed.receipt.payout.toString(),balanceCents:player.balance.toString(),receipt:journal.data.transactions.findLast(t=>t.label==="collect"&&t.status==="confirmed")?.signature}));
      return;
    }
    if(initial?.active||initial?.nextIndex.toNumber())throw new Error("This recoverable test wallet has an existing run; do not replay it");
    if(!process.argv.includes("--send")){
      console.log("V2_LIVE_REVIEW",JSON.stringify({wallet:wallet.publicKey.toBase58(),program:binary.program,elfHash:binary.sha256,plannedFundingLamports:100_000_000,stakeCents:100,room:roomId,testTransactionCeilingLamports:journal.ceiling,alreadyCommittedBufferLamports:3_110_509_875,sendRequired:true}));
      return;
    }
    if((await base.getBalance(wallet.publicKey))===0){
      await step("fund",()=>submit(base,payerWallet,new Transaction().add(SystemProgram.transfer({fromPubkey:payer.publicKey,toPubkey:wallet.publicKey,lamports:100_000_000}))));
    }
    const built=await buildStakedPreparation(wallet,100);
    session=built.session;
    note("prepared",{run:built.run.toBase58(),index:built.index,stakeCents:100});
    await step("prepare",()=>submitStakedPreparation(wallet,built));
    let snapshot=await state();
    for(let i=0;i<30&&!snapshot.delegated;i++){await pause(1000);snapshot=await state();}
    if(!snapshot.delegated)throw new Error("Delegation has not routed; recover this run");
    const er=await resolveEr(snapshot.address);
    if(!er.connection)throw new Error("Routed ER connection unavailable");
    note("er-binary",await verifyRuntimeBinary(er.connection));
    await action({start:{}});
    const guardian=QUESTS[roomId];
    await walkTo({x:guardian.x-1,y:guardian.y});
    await action({enter:{room:roomId}});
    const chamber=CHAMBERS[roomId];
    await walkTo({x:chamber.encounter.x-1,y:chamber.encounter.y});
    await step("request-loot",async()=>requestStakedLoot(wallet,await state(),session));
    for(let i=0;i<90;i++){
      snapshot=await state();
      if(snapshot.phase!=="pendingLoot")break;
      await pause(1000);
    }
    if(snapshot.phase==="pendingLoot")throw new Error("Real VRF request is pending; preserve this run and wait for the original callback");
    if(snapshot.phase!=="active"||snapshot.state.outcomeCount!==1||!await verifyStakedProof(snapshot))throw new Error("First VRF reward or proof invalid");
    note("vrf-reveal",{requestNonce:snapshot.state.requestNonce.toString(),gold:snapshot.state.outcomes[0].gold,randomness:Array.from(snapshot.state.outcomes[0].randomness)});
    await walkTo({x:chamber.entrance.x+1,y:chamber.entrance.y});
    await action({leave:{}});
    await walkTo({x:EXTRACTION_PORTAL.x-1,y:EXTRACTION_PORTAL.y});
    await action({beginExtract:{}});
    await pause(3500);
    await action({finishExtract:{}});
    snapshot=await state();
    if(!terminal(snapshot.phase)||!await verifyStakedProof(snapshot))throw new Error("Terminal payout did not verify");
    note("terminal",{phase:snapshot.phase,gold:snapshot.state.banked,payoutCents:snapshot.state.payout.toString()});
    await step("commit",()=>collectStaked(wallet,snapshot));
    for(let i=0;i<120;i++){
      snapshot=await state();
      if(!snapshot.delegated)break;
      await pause(1000);
    }
    if(snapshot.delegated)throw new Error("Accepted commit still delegated; reconcile the original intent");
    await step("collect",()=>collectStaked(wallet,snapshot));
    snapshot=await state();
    if(!snapshot.receipt||!snapshot.ticket?.settled||!await verifyStakedProof(snapshot))throw new Error("Receipt or exactly-once credit not confirmed");
    const player=await readPlayer(wallet);
    if(!player||player.active)throw new Error("Shared ledger did not clear active lock");
    note("confirmed-receipt",{run:snapshot.address.toBase58(),gold:snapshot.receipt.banked,payoutCents:snapshot.receipt.payout.toString(),balanceCents:player.balance.toString()});
    const liquid=await base.getBalance(wallet.publicKey);
    if(liquid>2_000_000)await step("sweep",()=>submit(base,wallet,new Transaction().add(SystemProgram.transfer({fromPubkey:wallet.publicKey,toPubkey:payer.publicKey,lamports:liquid-1_000_000}))));
    console.log("V2_LIVE_PASS",JSON.stringify({wallet:wallet.publicKey.toBase58(),run:snapshot.address.toBase58(),index:snapshot.state.index.toString(),rules:snapshot.state.rules,gold:snapshot.receipt.banked,payoutCents:snapshot.receipt.payout.toString(),receipt:journal.data.transactions.find(t=>t.label==="collect")?.signature}));
  }finally{restore();release();}
}
main().catch(error=>{console.error("V2_LIVE_STOP",String(error));process.exitCode=1;});
