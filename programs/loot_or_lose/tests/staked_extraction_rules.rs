use loot_or_lose::{
    extraction::{ExtractionCommand, ExtractionLoot, NO_ROOM},
    staked_extraction::{room_gold, RoomOutcomeKind, StakedExtractionRun, StakedPhase, StakedRoomOutcome},
};
use solana_keypair::Keypair;
use solana_signer::Signer;
use std::collections::{HashSet,VecDeque};
use loot_or_lose::{MAP,extraction::ROOM_POSITIONS};

fn fresh() -> StakedExtractionRun {
    StakedExtractionRun {
        authority: Keypair::new().pubkey(), index: 0, rules: 2, stake: 500,
        phase: StakedPhase::Prepared, x: 1, y: 1, chamber: NO_ROOM, arena_x: 1, arena_y: 1,
        hp: 100, opened: 0, cursed: false, items: [ExtractionLoot::empty(); 2],
        offer: ExtractionLoot::empty(), outcomes: [StakedRoomOutcome::empty(); 3], outcome_count: 0,
        pending_room: NO_ROOM, pending_slot: NO_ROOM, request_nonce: 0, nonce: 0,
        session_signer: Default::default(), session_expires: 0, started_at: 0, ended_at: 0,
        last_tick: 0, hazard_ms: 0, immune_until_ms: 0, last_move_second: 0, moves_this_second: 0,
        challenge_room: NO_ROOM, challenge_started: 0, extract_started: 0, banked: 0, payout: 0, bump: 255,
    }
}

#[test]
fn no_deadline_even_after_days_and_hazard_catchup_is_bounded() {
    let mut r=fresh();
    r.apply(0,ExtractionCommand::Start,1_000).unwrap();
    r.advance(1_000+10*24*3600).unwrap();
    assert_eq!(r.phase,StakedPhase::Active);
    assert_eq!(r.hp,100);
    r.x=7; r.y=4;
    r.advance(1_000+11*24*3600).unwrap();
    assert_eq!(r.phase,StakedPhase::Dead);
    assert_eq!(r.payout,0);
    r.verify().unwrap();
}

#[test]
fn chamber_time_freezes_arena_hazards_and_entering_slime_can_damage() {
    let mut r=fresh();r.apply(0,ExtractionCommand::Start,1_000).unwrap();
    r.chamber=0;r.advance(1_000+24*3600).unwrap();
    assert_eq!(r.hazard_ms,0);
    r.chamber=NO_ROOM;r.x=5;r.y=6;r.immune_until_ms=0;
    let nonce=r.nonce;
    r.apply(nonce,ExtractionCommand::Move {path:vec![1]},1_000+24*3600).unwrap();
    assert_eq!((r.x,r.y),(6,6));
    assert_eq!(r.hp,90);
}

#[test]
fn vrf_result_is_bound_to_room_slot_nonce_and_replay_fails() {
    let mut r=fresh();
    r.apply(0,ExtractionCommand::Start,1_000).unwrap();
    r.chamber=0; r.x=12; r.y=2;
    assert!(r.prepare_open(1,1_001).unwrap());
    assert_eq!(r.phase,StakedPhase::PendingLoot);
    assert!(r.apply(r.nonce,ExtractionCommand::Observe,1_002).is_err());
    assert!(r.resolve([3;32],1,1,0,1_002).is_err());
    assert!(r.resolve([3;32],2,0,0,1_002).is_err());
    r.resolve([3;32],1,0,0,1_002).unwrap();
    assert_eq!(r.outcomes[0].kind,RoomOutcomeKind::Loot);
    assert_eq!(r.outcomes[0].gold,room_gold(0,&[3;32]).unwrap());
    assert!(r.resolve([3;32],1,0,0,1_003).is_err());
    r.verify().unwrap();
    r.outcomes[0].gold+=1;
    assert!(r.verify().is_err());
}

#[test]
fn failed_challenge_never_requests_randomness_and_early_extract_is_allowed() {
    let mut r=fresh();
    r.apply(0,ExtractionCommand::Start,1_000).unwrap();
    r.chamber=1; r.x=12; r.y=2;
    r.apply(1,ExtractionCommand::BeginChallenge,1_001).unwrap();
    assert!(!r.prepare_open(2,1_003).unwrap()); // even offset fails
    assert_eq!(r.phase,StakedPhase::Active);
    assert_eq!(r.hp,80);
    assert_eq!(r.request_nonce,0);
    r.chamber=NO_ROOM; r.x=13; r.y=8;
    r.apply(3,ExtractionCommand::BeginExtract,1_004).unwrap();
    assert!(r.apply(4,ExtractionCommand::FinishExtract,1_005).is_err());
    r.apply(4,ExtractionCommand::FinishExtract,1_006).unwrap();
    assert_eq!(r.phase,StakedPhase::Extracted);
    assert_eq!(r.payout,0);
    r.verify().unwrap();
}

#[test]
fn pending_request_cannot_resolve_after_forfeit() {
    let mut r=fresh();
    r.apply(0,ExtractionCommand::Start,1_000).unwrap();
    r.chamber=0; r.x=12; r.y=2;
    r.prepare_open(1,1_001).unwrap();
    r.forfeit(1_002).unwrap();
    assert!(r.resolve([7;32],1,0,0,1_003).is_err());
    r.verify().unwrap();
}

#[test]
fn prepared_cancellation_refunds_and_cannot_be_repeated_after_start() {
    let mut r=fresh();r.cancel(1_000).unwrap();
    assert_eq!(r.payout,r.stake);r.verify().unwrap();
    assert!(r.cancel(1_001).is_err());
    let mut active=fresh();active.apply(0,ExtractionCommand::Start,1_000).unwrap();
    assert!(active.cancel(1_001).is_err());
    active.forfeit(1_002).unwrap();assert_eq!(active.payout,0);active.verify().unwrap();
}

#[test]
fn forged_nonloot_records_fail_settlement_verification() {
    let mut run=fresh();
    run.apply(0,ExtractionCommand::Start,1_000).unwrap();
    run.forfeit(1_001).unwrap();
    run.outcomes[0]=StakedRoomOutcome {room:0,kind:RoomOutcomeKind::Empty,randomness:[0;32],gold:0,request_nonce:0};
    run.outcome_count=1;run.opened=1;
    assert!(run.verify().is_err());
    run.outcomes[0].kind=RoomOutcomeKind::Heal;
    assert!(run.verify().is_err());
}

#[test]
fn revocation_during_pending_loot_preserves_the_request_and_its_proof() {
    let mut run=fresh();
    let old_key=Keypair::new().pubkey();
    assert!(run.authorize_session(old_key,1_241,1_000).is_err());
    run.authorize_session(old_key,1_240,1_000).unwrap();
    run.apply(run.nonce,ExtractionCommand::Start,1_000).unwrap();
    run.chamber=0;run.x=12;run.y=2;
    run.prepare_open(run.nonce,1_001).unwrap();
    let request=run.request_nonce;
    let slot=run.pending_slot;
    let before=run.nonce;
    run.revoke_session().unwrap();
    assert!(run.nonce>before);
    assert_eq!(run.request_nonce,request);
    assert_eq!(run.pending_slot,slot);
    assert_eq!(run.phase,StakedPhase::PendingLoot);
    assert_eq!(run.session_signer,Default::default());
    run.resolve([9;32],request,0,slot,1_002).unwrap();
    assert_eq!(run.outcome_count,1);
    run.verify().unwrap();
}

#[test]
fn every_room_is_reachable_as_the_first_selection_with_a_valid_path() {
    for (room,door) in ROOM_POSITIONS.iter().enumerate() {
        let mut run=fresh();run.apply(0,ExtractionCommand::Start,1_000).unwrap();
        let mut queue=VecDeque::from([(1u8,1u8,Vec::<u8>::new())]);
        let mut seen=HashSet::from([(1u8,1u8)]);
        let path=loop {
            let (x,y,path)=queue.pop_front().expect("reachable door");
            if x.abs_diff(door.0)+y.abs_diff(door.1)<=1 && !(y==6&&(6..=9).contains(&x)) && !(x==7&&y==4) {break path;}
            for (dir,(dx,dy)) in [(0,(0,-1)),(1,(1,0)),(2,(0,1)),(3,(-1,0))] {
                let nx=x as i16+dx;let ny=y as i16+dy;
                if nx<0||ny<0||nx>=16||ny>=10||MAP[ny as usize][nx as usize]!=b'.' {continue;}
                let next=(nx as u8,ny as u8);
                if seen.insert(next) {let mut p=path.clone();p.push(dir);queue.push_back((next.0,next.1,p));}
            }
        };
        for chunk in path.chunks(4) {
            let nonce=run.nonce;
            run.apply(nonce,ExtractionCommand::Move {path:chunk.to_vec()},1_001+(nonce as i64)).unwrap();
        }
        let nonce=run.nonce;
        run.apply(nonce,ExtractionCommand::Enter {room:room as u8},1_002+nonce as i64).unwrap();
        assert_eq!(run.chamber,room as u8);
        assert_eq!((run.arena_x,run.arena_y),
            {let last=path.iter().fold((1i16,1i16),|(x,y),dir|match dir {0=>(x,y-1),1=>(x+1,y),2=>(x,y+1),_=>(x-1,y)});(last.0 as u8,last.1 as u8)});
    }
}

#[test]
fn three_distinct_room_proofs_and_inventory_replacement_define_payout() {
    let mut r=fresh();r.apply(0,ExtractionCommand::Start,1_000).unwrap();
    for room in [0u8,3,5] {
        r.chamber=room;r.x=12;r.y=2;
        if room==5 {let nonce=r.nonce;r.apply(nonce,ExtractionCommand::BeginChallenge,1_030).unwrap();}
        let nonce=r.nonce;
        let now=if room==5 {1_031} else {1_020+room as i64};
        assert!(r.prepare_open(nonce,now).unwrap());
        let bytes=[room+1;32];let request=r.request_nonce;let slot=r.pending_slot;
        r.resolve(bytes,request,room,slot,now+1).unwrap();
    }
    assert_eq!(r.outcome_count,3);assert_eq!(r.opened.count_ones(),3);
    assert_eq!(r.offer.room,5);
    let old=r.items[0].value;
    let nonce=r.nonce;r.apply(nonce,ExtractionCommand::ChooseItem {slot:0},1_033).unwrap();
    assert_eq!(r.items[0].room,5);assert_ne!(r.items[0].value,old);
    r.chamber=NO_ROOM;r.x=13;r.y=8;
    let nonce=r.nonce;r.apply(nonce,ExtractionCommand::BeginExtract,1_034).unwrap();
    let nonce=r.nonce;r.apply(nonce,ExtractionCommand::FinishExtract,1_036).unwrap();
    assert_eq!(r.banked,r.items[0].value+r.items[1].value);
    r.verify().unwrap();
    assert!(r.payout<=750);
}
