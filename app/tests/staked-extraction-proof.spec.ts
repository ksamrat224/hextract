import { test, expect } from "@playwright/test";
import { BN } from "@coral-xyz/anchor";
import { PublicKey } from "@solana/web3.js";
import { sampledGold, stakedRunAddress, verifyStakedProof, type StakedSnapshot } from "../src/lib/staked-extraction-chain";

test("all room samples stay inside their published ranges",async()=>{
  const ranges=[[20,40],[45,90],[15,25],[80,140],[10,120],[150,250]];
  for(let room=0;room<6;room++)for(const seed of [0,1,127,255]){
    const value=await sampledGold(room,Array(32).fill(seed));
    expect(value).toBeGreaterThanOrEqual(ranges[room][0]);expect(value).toBeLessThanOrEqual(ranges[room][1]);
  }
});
test("room proof and return are recomputed from committed values",async()=>{
  const authority=new PublicKey("11111111111111111111111111111111"),index=0,randomness=Array(32).fill(7);
  const gold=await sampledGold(0,randomness),address=stakedRunAddress(authority,index);
  const snapshot={address,phase:"extracted",state:{authority,index:new BN(index),rules:2,stake:new BN(500),outcomeCount:1,outcomes:[{room:0,kind:{loot:{}},randomness,gold,requestNonce:new BN(1)},{room:255,kind:{empty:{}},randomness:Array(32).fill(0),gold:0,requestNonce:new BN(0)},{room:255,kind:{empty:{}},randomness:Array(32).fill(0),gold:0,requestNonce:new BN(0)}],opened:1,items:[{room:0,value:gold},{room:255,value:0}],banked:gold,payout:new BN(125),endedAt:new BN(100)},ticket:{authority,index:new BN(index),stake:new BN(500),reserve:new BN(750),settled:false,payout:new BN(0)},receipt:null} as unknown as StakedSnapshot;
  expect(await verifyStakedProof(snapshot)).toBe(true);
  snapshot.state.outcomes[0].gold++;
  expect(await verifyStakedProof(snapshot)).toBe(false);
});
