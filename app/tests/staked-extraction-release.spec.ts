import {test,expect} from "@playwright/test";
import {PublicKey} from "@solana/web3.js";
import {assertV2ReleaseStage,v2ReleaseArgs} from "../scripts/staked-extraction-release";
import type {StakedSnapshot} from "../src/lib/staked-extraction-chain";

const wallet="11111111111111111111111111111111";
test("V2 release checks require an explicit wallet, index and stage",()=>{
  expect(v2ReleaseArgs([`--wallet=${wallet}`,"--index=7","--stage=er"])).toEqual({wallet:new PublicKey(wallet),index:7,stage:"er"});
  expect(()=>v2ReleaseArgs([`--wallet=${wallet}`,"--index=7"])).toThrow();
  expect(()=>v2ReleaseArgs([`--wallet=${wallet}`,"--index=-1","--stage=settled"])).toThrow();
  expect(()=>v2ReleaseArgs([`--wallet=${wallet}`,"--index=7","--stage=er","--stage=settled"])).toThrow();
});
test("routed ER and settled receipt checks cannot pass the wrong lifecycle",()=>{
  const run={state:{rules:2},delegated:false,endpoint:undefined,receipt:null,ticket:{settled:false}} as unknown as StakedSnapshot;
  expect(()=>assertV2ReleaseStage("er",run)).toThrow();
  expect(()=>assertV2ReleaseStage("settled",run)).toThrow();
  run.delegated=true;run.endpoint="https://devnet-as.magicblock.app";
  expect(()=>assertV2ReleaseStage("er",run)).not.toThrow();
  run.delegated=false;run.receipt={} as StakedSnapshot["receipt"];run.ticket!.settled=true;
  expect(()=>assertV2ReleaseStage("settled",run)).not.toThrow();
  run.state.rules=1;
  expect(()=>assertV2ReleaseStage("settled",run)).toThrow();
});
