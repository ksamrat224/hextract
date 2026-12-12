/** Read-only V2 release check. This script never loads a keypair or submits a transaction. */
import type { AnchorWallet } from "@solana/wallet-adapter-react";
import { PublicKey, type Transaction, type VersionedTransaction } from "@solana/web3.js";
import { base, DEPLOYED_ID, PROGRAM_ID, resolveEr } from "../src/lib/chain";
import { readPlayer } from "../src/lib/hunt-chain";
import { readStakedRun, stakedRunAddress, verifyStakedProof } from "../src/lib/staked-extraction-chain";
import { verifyRuntimeBinary } from "./hunt-release";

export type V2ReleaseStage="base"|"er"|"settled";
export function v2ReleaseArgs(args:string[]){
  const values=new Map<string,string>();
  for(const arg of args){
    const match=/^--(wallet|index|stage)=(.+)$/.exec(arg);
    if(!match||values.has(match[1]))throw new Error(`Invalid or duplicate argument: ${arg}`);
    values.set(match[1],match[2]);
  }
  if(values.size!==3)throw new Error("Supply --wallet=PUBKEY --index=N --stage=base|er|settled");
  const wallet=new PublicKey(values.get("wallet")!);
  const index=Number(values.get("index"));
  const stage=values.get("stage");
  if(!Number.isSafeInteger(index)||index<0||!stage||!["base","er","settled"].includes(stage))throw new Error("Invalid V2 index or release stage");
  return {wallet,index,stage:stage as V2ReleaseStage};
}
export function assertV2ReleaseStage(stage:V2ReleaseStage,snapshot:Awaited<ReturnType<typeof readStakedRun>>){
  if(!snapshot||snapshot.state.rules!==2)throw new Error("Expected one stored V2 run");
  if(stage==="er"&&(!snapshot.delegated||!snapshot.endpoint||snapshot.receipt))throw new Error("Expected an unsettled run on its routed ER");
  if(stage==="settled"&&(snapshot.delegated||!snapshot.receipt||!snapshot.ticket?.settled))throw new Error("Expected a committed V2 run, settled ticket and one base receipt");
}
async function main(){
  if(process.env.NEXT_PUBLIC_NETWORK!=="devnet"||DEPLOYED_ID!==PROGRAM_ID.toBase58())throw new Error("Configured Devnet program required");
  const {wallet:authority,index,stage}=v2ReleaseArgs(process.argv.slice(2));
  const binary=await verifyRuntimeBinary(base);
  if(stage==="base"){
    console.log("STAKED_EXTRACTION_V2_EVIDENCE",JSON.stringify({stage,network:"devnet",program:PROGRAM_ID.toBase58(),wallet:authority.toBase58(),index,binary}));
    return;
  }
  const readWallet={publicKey:authority,signTransaction:async<T extends Transaction|VersionedTransaction>():Promise<T>=>{throw new Error("Read-only verifier cannot sign");},signAllTransactions:async<T extends Transaction|VersionedTransaction>():Promise<T[]>=>{throw new Error("Read-only verifier cannot sign");}} as AnchorWallet;
  const address=stakedRunAddress(authority,index);
  const route=await resolveEr(address);
  const erBinary=route.connection?await verifyRuntimeBinary(route.connection):null;
  const [snapshot,player]=await Promise.all([readStakedRun(readWallet,index),readPlayer(readWallet)]);
  assertV2ReleaseStage(stage,snapshot);
  if(!snapshot||!await verifyStakedProof(snapshot))throw new Error("Committed room proof or payout did not verify");
  const run=snapshot.state;
  console.log("STAKED_EXTRACTION_V2_EVIDENCE",JSON.stringify({stage,network:"devnet",program:PROGRAM_ID.toBase58(),wallet:authority.toBase58(),index,run:address.toBase58(),rules:run.rules,phase:snapshot.phase,delegated:snapshot.delegated,endpoint:snapshot.endpoint??null,nonce:run.nonce.toString(),requestNonce:run.requestNonce.toString(),pendingRoom:run.pendingRoom,opened:run.opened,outcomeCount:run.outcomeCount,stake:run.stake.toString(),banked:run.banked,payout:run.payout.toString(),reserve:snapshot.ticket?.reserve.toString()??null,ticketSettled:snapshot.ticket?.settled??null,receipt:snapshot.receipt?{rules:snapshot.receipt.rules,payout:snapshot.receipt.payout.toString(),endedAt:snapshot.receipt.endedAt.toString()}:null,playerBalance:player?.balance.toString()??null,playerActive:player?.active??null,binary,erBinary}));
}
if(process.argv[1]?.endsWith("staked-extraction-release.ts"))main().catch(error=>{console.error(String(error));process.exitCode=1;});
