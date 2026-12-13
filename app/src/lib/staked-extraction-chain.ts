import { BN } from "@coral-xyz/anchor";
import { Buffer } from "buffer";
import { ComputeBudgetProgram, PublicKey, SystemProgram, Transaction } from "@solana/web3.js";
import type { AnchorWallet } from "@solana/wallet-adapter-react";
import { base, buildGameSession, DEPLOYED_ID, PendingSubmission, program, PROGRAM_ID, readAccount, resolveEr, rpcDeadline, submit, submitSession, type GameSession } from "./chain";
import { houseAddress, playerAddress, readHouse, readPlayer } from "./hunt-chain";
import { extractionReserve, extractionReturn } from "../game/staked-extraction-economy";
import { ROOMS } from "../game/extraction-rules";

export const stakedExtractionEnabled = process.env.NEXT_PUBLIC_STAKED_EXTRACTION_V2_ENABLED === "true" && process.env.NEXT_PUBLIC_NETWORK === "devnet" && DEPLOYED_ID === PROGRAM_ID.toBase58();
export type StakedPhase = "prepared" | "active" | "pendingLoot" | "extracted" | "dead" | "forfeited" | "cancelled";
export type StakedOutcome = { room:number; kind:Record<"empty"|"loot"|"heal"|"failedChallenge"|"curseDeath",object>; randomness:number[]; gold:number; requestNonce:BN };
export type StakedRun = {
  authority:PublicKey; index:BN; rules:number; stake:BN; phase:Record<StakedPhase,object>; x:number; y:number; chamber:number; arenaX:number; arenaY:number; hp:number; opened:number; cursed:boolean;
  items:{room:number;value:number}[]; offer:{room:number;value:number}; outcomes:StakedOutcome[]; outcomeCount:number; pendingRoom:number; pendingSlot:number; requestNonce:BN; nonce:BN;
  sessionSigner:PublicKey; sessionExpires:BN; startedAt:BN; endedAt:BN; lastTick:BN; hazardMs:BN; immuneUntilMs:BN; lastMoveSecond:BN; movesThisSecond:number;
  challengeRoom:number; challengeStarted:BN; extractStarted:BN; banked:number; payout:BN; bump:number;
};
export type StakedTicket = {authority:PublicKey;index:BN;stake:BN;reserve:BN;settled:boolean;payout:BN;bump:number};
export type StakedReceipt = {authority:PublicKey;run:PublicKey;index:BN;rules:number;stake:BN;banked:number;payout:BN;phase:Record<StakedPhase,object>;endedAt:BN;bump:number};
export type StakedSnapshot = {address:PublicKey;state:StakedRun;phase:StakedPhase;delegated:boolean;endpoint?:string;ticket:StakedTicket|null;receipt:StakedReceipt|null};
export type StakedCommand = {start:object}|{move:{path:number[]}}|{enter:{room:number}}|{leave:object}|{beginChallenge:object}|{open:{heal:boolean}}|{chooseItem:{slot:number}}|{beginExtract:object}|{cancelExtract:object}|{finishExtract:object}|{observe:object};
const pda=(seed:string, authority:PublicKey,index?:number)=>PublicKey.findProgramAddressSync([Buffer.from(seed),authority.toBuffer(),...(index===undefined?[]:[new BN(index).toArrayLike(Buffer,"le",8)])],PROGRAM_ID)[0];
export const stakedRunAddress=(authority:PublicKey,index:number)=>pda("extract-run-v2",authority,index);
export const stakedTicketAddress=(authority:PublicKey,index:number)=>pda("extract-ticket-v2",authority,index);
export const stakedReceiptAddress=(run:PublicKey)=>PublicKey.findProgramAddressSync([Buffer.from("extract-receipt-v2"),run.toBuffer()],PROGRAM_ID)[0];
export type StakedSessionRecord={authority:string;index:number;signer:string;token:string;expiresAt:number;ending:boolean};
const sessionKey=(authority:PublicKey,index:number)=>`hextract:staked-session:v2:${PROGRAM_ID}:${authority}:${index}`;
const commitKey=(authority:PublicKey,index:number)=>`hextract:staked-commit:v2:${PROGRAM_ID}:${authority}:${index}`;
export function stakedCommitPending(authority:PublicKey,index:number){try{return localStorage.getItem(commitKey(authority,index))!==null;}catch{return false;}}
function markStakedCommit(authority:PublicKey,index:number,signature:string){try{localStorage.setItem(commitKey(authority,index),signature);}catch{/* The transaction journal still protects uncertain submissions. */}}
export function clearStakedCommit(authority:PublicKey,index:number,signature?:string){try{const key=commitKey(authority,index);if(!signature||localStorage.getItem(key)===signature)localStorage.removeItem(key);}catch{/* Public marker is optional. */}}
export function saveStakedSession(wallet:AnchorWallet,index:number,session:GameSession,ending=false){
  const value:StakedSessionRecord={authority:wallet.publicKey.toBase58(),index,signer:session.signer.publicKey.toBase58(),token:session.token.toBase58(),expiresAt:session.expiresAt,ending};
  try{localStorage.setItem(sessionKey(wallet.publicKey,index),JSON.stringify(value));}catch{/* Public metadata is optional; onchain signer remains recoverable. */}
  return value;
}
export function readStakedSession(wallet:AnchorWallet,index:number):StakedSessionRecord|null{
  try{const value=JSON.parse(localStorage.getItem(sessionKey(wallet.publicKey,index))||"null");
    if(value?.authority!==wallet.publicKey.toBase58()||value.index!==index||!Number.isFinite(value.expiresAt))return null;
    new PublicKey(value.signer);new PublicKey(value.token);return value;
  }catch{return null;}
}
export function clearStakedSession(wallet:AnchorWallet,index:number){try{localStorage.removeItem(sessionKey(wallet.publicKey,index));}catch{/* Already closed onchain. */}}
export function markStakedSessionEnding(wallet:AnchorWallet,index:number,signer:PublicKey,token:PublicKey,expiresAt:number){
  const value:StakedSessionRecord={authority:wallet.publicKey.toBase58(),index,signer:signer.toBase58(),token:token.toBase58(),expiresAt,ending:true};
  try{localStorage.setItem(sessionKey(wallet.publicKey,index),JSON.stringify(value));}catch{/* Public metadata can be derived from onchain state until revocation. */}
}
export async function tokenForStakedSigner(wallet:AnchorWallet,signer:PublicKey){
  const {SessionTokenManager}=await import("@magicblock-labs/gum-sdk");
  const manager=new SessionTokenManager(wallet,base);
  return PublicKey.findProgramAddressSync([Buffer.from("session_token_v2"),PROGRAM_ID.toBuffer(),signer.toBuffer(),wallet.publicKey.toBuffer()],manager.program.programId)[0];
}
const phase=(value:Record<StakedPhase,object>):StakedPhase=>{
  const keys=Object.keys(value); if(keys.length!==1 || !["prepared","active","pendingLoot","extracted","dead","forfeited","cancelled"].includes(keys[0])) throw new Error("Unknown Extraction phase"); return keys[0] as StakedPhase;
};
const ensure=()=>{if(!stakedExtractionEnabled) throw new Error("Staked Extraction V2 is awaiting verified deployment");};
export async function readStakedRun(wallet:AnchorWallet,index:number,withReceipt=true):Promise<StakedSnapshot|null>{
  const address=stakedRunAddress(wallet.publicKey,index), route=await resolveEr(address);
  const state=await readAccount<StakedRun>(route.connection||base,wallet,address,"stakedExtractionRun");
  if(!state) return null;
  if(!state.authority.equals(wallet.publicKey)||state.index.toNumber()!==index||state.rules!==2) throw new Error("Wrong Extraction run");
  const [ticket,receipt]=await Promise.all([
    readAccount<StakedTicket>(base,wallet,stakedTicketAddress(wallet.publicKey,index),"stakedExtractionTicket"),
    withReceipt?readAccount<StakedReceipt>(base,wallet,stakedReceiptAddress(address),"stakedExtractionReceipt"):Promise.resolve(null),
  ]);
  return {address,state,phase:phase(state.phase),delegated:route.delegated,endpoint:route.endpoint,ticket,receipt};
}
/** Recompute every VRF room reward and the final return before displaying a verified receipt. */
export async function verifyStakedProof(snapshot:StakedSnapshot):Promise<boolean>{
  const r=snapshot.state,t=snapshot.ticket;
  if(!t||r.rules!==2||r.outcomeCount>3||r.outcomes.length!==3||r.stake.toNumber()!==t.stake.toNumber()||t.reserve.toNumber()!==extractionReserve(t.stake.toNumber())||!t.authority.equals(r.authority)||!t.index.eq(r.index)||!snapshot.address.equals(stakedRunAddress(r.authority,r.index.toNumber()))) return false;
  let mask=0,lastNonce=0;
  for(const o of r.outcomes.slice(0,r.outcomeCount)){
    if(o.room<0||o.room>=6||mask&(1<<o.room)) return false;
    mask|=1<<o.room;
    const kind=Object.keys(o.kind)[0];
    if(kind==="loot"){
      if(o.requestNonce.toNumber()<=lastNonce||o.randomness.length!==32||await sampledGold(o.room,o.randomness)!==o.gold)return false;
      lastNonce=o.requestNonce.toNumber();
    }else if(!["heal","failedChallenge","curseDeath"].includes(kind)||kind==="heal"&&o.room!==2||kind==="failedChallenge"&&o.room!==1&&o.room!==5||o.gold!==0||o.requestNonce.toNumber()!==0||o.randomness.some(Boolean))return false;
  }
  if(mask!==r.opened)return false;
  const items=r.items.filter(i=>i.room!==255),seen=new Set<number>(); let total=0;
  for(const item of items){if(seen.has(item.room)||!r.outcomes.slice(0,r.outcomeCount).some(o=>o.room===item.room&&Object.keys(o.kind)[0]==="loot"&&o.gold===item.value))return false;seen.add(item.room);total+=item.value;}
  const gold=snapshot.phase==="extracted"?total:0;
  const payout=snapshot.phase==="cancelled"?r.stake.toNumber():extractionReturn(r.stake.toNumber(),gold,snapshot.phase==="extracted");
  const receipt=snapshot.receipt;
  return r.banked===gold&&r.payout.toNumber()===payout&&payout<=t.reserve.toNumber()&&(!receipt||receipt.rules===2&&receipt.payout.toNumber()===payout&&receipt.banked===gold&&receipt.stake.eq(r.stake)&&receipt.index.eq(r.index)&&receipt.authority.equals(r.authority)&&receipt.run.equals(snapshot.address)&&receipt.endedAt.eq(r.endedAt)&&phase(receipt.phase)===snapshot.phase);
}
export async function sampledGold(room:number,randomness:number[]):Promise<number>{
  const range=ROOMS[room];if(!range||randomness.length!==32)throw new Error("Invalid room proof");
  const span=BigInt(range.max-range.min+1), max=(BigInt(1)<<BigInt(64))-BigInt(1), limit=max-max%span;
  let bytes=Uint8Array.from(randomness);
  for(;;){
    const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
    for(let i=0;i<4;i++){const value=view.getBigUint64(i*8,true);if(value<limit)return range.min+Number(value%span);}
    const input=Buffer.concat([Buffer.from("hextract:room-rejection:v2"),Buffer.from(bytes)]);
    bytes=new Uint8Array(await crypto.subtle.digest("SHA-256",input));
  }
}
/** Construct once; callers retain this signed identity until reconciliation succeeds. */
export async function buildStakedPreparation(wallet:AnchorWallet,stake:number){
  ensure();
  const [player,house]=await Promise.all([readPlayer(wallet),readHouse(wallet)]);
  if(player?.active){const index=player.activeIndex.toNumber(),run=await readStakedRun(wallet,index);throw new Error(run?`Recover Extraction run ${index} before staking again`:`Recover the active Hunt or Extraction run ${index} before staking again`);}
  const index=player?.nextIndex.toNumber()??0,authority=wallet.publicKey,run=stakedRunAddress(authority,index);
  if(await readAccount<StakedRun>(base,wallet,run,"stakedExtractionRun"))throw new Error("Existing run needs recovery");
  const p=program(base,wallet),common={authority,systemProgram:SystemProgram.programId};
  const setup=new Transaction().add(ComputeBudgetProgram.setComputeUnitLimit({units:1_000_000}));
  if(!house)setup.add(await p.methods.initializeHuntHouse().accountsPartial({...common,house:houseAddress()}).instruction());
  if(!player)setup.add(await p.methods.initializeHuntPlayer().accountsPartial({...common,player:playerAddress(authority)}).instruction());
  setup.add(await p.methods.createStakedExtractionV2(new BN(index),new BN(stake)).accountsPartial({...common,house:houseAddress(),player:playerAddress(authority),ticket:stakedTicketAddress(authority,index),run}).instruction());
  const built=await buildGameSession(wallet);
  setup.add(...built.transaction.instructions);
  setup.add(await p.methods.authorizeStakedExtractionV2(new BN(index),built.session.signer.publicKey,new BN(built.session.expiresAt)).accountsPartial({run,authority}).instruction());
  const delegation=await p.methods.delegateStakedExtractionV2(new BN(index)).accountsPartial({run,authority}).instruction();
  const combined=new Transaction().add(...setup.instructions,delegation);
  return {index,run,session:built.session,sessionBuild:built,setup,delegation,combined};
}
export async function submitStakedPreparation(wallet:AnchorWallet,built:Awaited<ReturnType<typeof buildStakedPreparation>>,guard:()=>void=()=>{}){
  const block=await rpcDeadline(base.getLatestBlockhash("confirmed"));
  built.combined.feePayer=wallet.publicKey;built.combined.recentBlockhash=block.blockhash;
  let combinedFits=true;
  try{combinedFits=built.combined.serialize({requireAllSignatures:false,verifySignatures:false}).length<=1232;}catch{combinedFits=false;}
  if(combinedFits){
    try{
      const simulation=await rpcDeadline(base.simulateTransaction(built.combined));
      if(simulation.value.err){const text=JSON.stringify(simulation.value.err)+JSON.stringify(simulation.value.logs||[]);if(/computational budget exceeded|too large|1232/i.test(text))combinedFits=false;else throw new Error(`Preparation simulation failed: ${text}`);}
    }catch(error){if(/too large|1232|computational budget exceeded/i.test(String(error)))combinedFits=false;else throw error;}
  }
  if(combinedFits)return [await submit(base,wallet,built.combined,[built.session.signer],guard)];
  // Explicitly numbered, and never continue after rejection or uncertain confirmation.
  const first=await submit(base,wallet,built.setup,[built.session.signer],guard);
  const second=await submit(base,wallet,new Transaction().add(built.delegation),[],guard);
  return [first,second];
}
export async function finishStakedDelegation(wallet:AnchorWallet,snapshot:StakedSnapshot,guard:()=>void=()=>{}){
  ensure();
  if(snapshot.phase!=="prepared"||snapshot.delegated)throw new Error("Run is already delegated or no longer prepared");
  const tx=await program(base,wallet).methods.delegateStakedExtractionV2(new BN(snapshot.state.index)).accountsPartial({run:snapshot.address,authority:wallet.publicKey}).transaction();
  return submit(base,wallet,tx,[],guard);
}
export async function stakedSession(wallet:AnchorWallet,snapshot:StakedSnapshot,session:GameSession|null,guard:()=>void=()=>{}){
  ensure();const route=await resolveEr(snapshot.address),connection=route.connection||base;
  const p=program(connection,wallet),method=session?p.methods.authorizeStakedExtractionV2(new BN(snapshot.state.index),session.signer.publicKey,new BN(session.expiresAt)):p.methods.revokeStakedExtractionV2(new BN(snapshot.state.index));
  return submit(connection,wallet,await method.accountsPartial({run:snapshot.address,authority:wallet.publicKey}).transaction(),[],guard);
}
export async function stakedAction(wallet:AnchorWallet,snapshot:StakedSnapshot,command:StakedCommand,session?:GameSession,guard:()=>void=()=>{}){
  ensure();const route=await resolveEr(snapshot.address);if(!route.connection)throw new Error("Run is not delegated; recover before acting");
  const encoded="move" in command?{move:{path:Buffer.from(command.move.path)}}:command;
  const tx=await program(route.connection,wallet).methods.stakedExtractionActionV2(new BN(snapshot.state.index),snapshot.state.nonce,encoded).accountsPartial({run:snapshot.address,signer:session?.signer.publicKey??wallet.publicKey,sessionToken:session?.token??PROGRAM_ID}).transaction();
  return session?submitSession(route.connection,session,tx,guard):submit(route.connection,wallet,tx,[],guard);
}
export async function requestStakedLoot(wallet:AnchorWallet,snapshot:StakedSnapshot,session?:GameSession,guard:()=>void=()=>{}){
  ensure();const route=await resolveEr(snapshot.address);if(!route.connection)throw new Error("Run is not delegated");
  const tx=await program(route.connection,wallet).methods.requestStakedLootV2(new BN(snapshot.state.index),snapshot.state.nonce).accountsPartial({run:snapshot.address,signer:session?.signer.publicKey??wallet.publicKey,sessionToken:session?.token??PROGRAM_ID,oracleQueue:new PublicKey("5hBR571xnXppuCPveTrctfTU7tJLSN94nq7kv7FRK5Tc")}).transaction();
  return session?submitSession(route.connection,session,tx,guard):submit(route.connection,wallet,tx,[],guard);
}
export async function walletStakedTerminal(wallet:AnchorWallet,snapshot:StakedSnapshot,kind:"cancel"|"forfeit",guard:()=>void=()=>{}){
  ensure();const route=await resolveEr(snapshot.address),connection=route.connection||base;
  const method=kind==="cancel"?program(connection,wallet).methods.cancelStakedExtractionV2(new BN(snapshot.state.index)):program(connection,wallet).methods.forfeitStakedExtractionV2(new BN(snapshot.state.index));
  return submit(connection,wallet,await method.accountsPartial({run:snapshot.address,authority:wallet.publicKey}).transaction(),[],guard);
}
export async function collectStaked(wallet:AnchorWallet,snapshot:StakedSnapshot,guard:()=>void=()=>{}){
  ensure();if(!["extracted","dead","forfeited","cancelled"].includes(snapshot.phase))throw new Error("Run is not terminal");
  if(!await verifyStakedProof(snapshot))throw new Error("Extraction proof or payout did not verify");
  const route=await resolveEr(snapshot.address);
  const index=snapshot.state.index.toNumber();
  if(route.connection){
    if(stakedCommitPending(wallet.publicKey,index))return null;
    const tx=await program(route.connection,wallet).methods.finalizeStakedExtractionV2(new BN(snapshot.state.index)).accountsPartial({run:snapshot.address,authority:wallet.publicKey}).transaction();
    try{
      const signature=await submit(route.connection,wallet,tx,[],guard);
      markStakedCommit(wallet.publicKey,index,signature);
      return signature;
    }catch(error){
      if(error instanceof PendingSubmission)markStakedCommit(wallet.publicKey,index,error.signature);
      throw error;
    }
  }
  if(snapshot.receipt){clearStakedCommit(wallet.publicKey,index);return null;}
  const tx=await program(base,wallet).methods.collectStakedExtractionV2(new BN(snapshot.state.index)).accountsPartial({house:houseAddress(),player:playerAddress(wallet.publicKey),ticket:stakedTicketAddress(wallet.publicKey,snapshot.state.index.toNumber()),run:snapshot.address,receipt:stakedReceiptAddress(snapshot.address),authority:wallet.publicKey,systemProgram:SystemProgram.programId}).transaction();
  const signature=await submit(base,wallet,tx,[],guard);
  clearStakedCommit(wallet.publicKey,index);
  return signature;
}
