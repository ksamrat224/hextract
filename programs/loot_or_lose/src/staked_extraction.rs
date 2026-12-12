//! Repeatable, demo-credit Extraction rules. V1 event accounts remain untouched.
use crate::{extraction::{ExtractionCommand, ExtractionLoot, CHAMBER_MAPS, NO_ROOM, ROOM_POSITIONS, ROOM_RANGES}, extraction_stake::{extraction_reserve, extraction_return, STAKED_EXTRACTION_RULES}, hunt::{HuntHouse, HuntPlayer, HUNT_HOUSE_SEED, HUNT_PLAYER_SEED}, GameError, MAP};
use anchor_lang::{prelude::*, Discriminator};
use ephemeral_rollups_sdk::{anchor::{commit, delegate, vrf, vrf_callback}, cpi::DelegateConfig, ephem::{FoldableIntentBuilder, MagicIntentBundleBuilder}, vrf::{self, instructions::{create_request_scoped_randomness_ix, RequestRandomnessParams}, types::SerializableAccountMeta}};
use session_keys::{Session, SessionTokenV2};
use solana_sha256_hasher::hashv;

pub const STAKED_RUN_SEED: &[u8] = b"extract-run-v2";
pub const STAKED_TICKET_SEED: &[u8] = b"extract-ticket-v2";
pub const STAKED_RECEIPT_SEED: &[u8] = b"extract-receipt-v2";

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, Debug, InitSpace)]
pub enum StakedPhase { Prepared, Active, PendingLoot, Extracted, Dead, Forfeited, Cancelled }
#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, Debug, InitSpace)]
pub enum RoomOutcomeKind { Empty, Loot, Heal, FailedChallenge, CurseDeath }
#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, Debug, InitSpace)]
pub struct StakedRoomOutcome {
    pub room: u8,
    pub kind: RoomOutcomeKind,
    pub randomness: [u8; 32],
    pub gold: u16,
    pub request_nonce: u64,
}
impl StakedRoomOutcome {
    pub fn empty() -> Self { Self { room: NO_ROOM, kind: RoomOutcomeKind::Empty, randomness: [0; 32], gold: 0, request_nonce: 0 } }
}

#[account]
#[derive(InitSpace)]
pub struct StakedExtractionRun {
    pub authority: Pubkey,
    pub index: u64,
    pub rules: u8,
    pub stake: u64,
    pub phase: StakedPhase,
    pub x: u8,
    pub y: u8,
    pub chamber: u8,
    pub arena_x: u8,
    pub arena_y: u8,
    pub hp: u8,
    pub opened: u8,
    pub cursed: bool,
    pub items: [ExtractionLoot; 2],
    pub offer: ExtractionLoot,
    pub outcomes: [StakedRoomOutcome; 3],
    pub outcome_count: u8,
    pub pending_room: u8,
    pub pending_slot: u8,
    pub request_nonce: u64,
    pub nonce: u64,
    pub session_signer: Pubkey,
    pub session_expires: i64,
    pub started_at: i64,
    pub ended_at: i64,
    pub last_tick: i64,
    pub hazard_ms: u64,
    pub immune_until_ms: u64,
    pub last_move_second: i64,
    pub moves_this_second: u8,
    pub challenge_room: u8,
    pub challenge_started: i64,
    pub extract_started: i64,
    pub banked: u16,
    pub payout: u64,
    pub bump: u8,
}
#[account]
#[derive(InitSpace)]
pub struct StakedExtractionTicket {
    pub authority: Pubkey,
    pub index: u64,
    pub stake: u64,
    pub reserve: u64,
    pub settled: bool,
    pub payout: u64,
    pub bump: u8,
}
#[account]
#[derive(InitSpace)]
pub struct StakedExtractionReceipt {
    pub authority: Pubkey,
    pub run: Pubkey,
    pub index: u64,
    pub rules: u8,
    pub stake: u64,
    pub banked: u16,
    pub payout: u64,
    pub phase: StakedPhase,
    pub ended_at: i64,
    pub bump: u8,
}

fn adjacent(a: (u8, u8), b: (u8, u8)) -> bool { a.0.abs_diff(b.0) as u16 + a.1.abs_diff(b.1) as u16 <= 1 }
fn walkable(chamber: u8, x: u8, y: u8) -> bool {
    if x >= 16 || y >= 10 { return false; }
    if chamber == NO_ROOM { MAP[y as usize][x as usize] == b'.' }
    else { CHAMBER_MAPS.get(chamber as usize).is_some_and(|map| map[y as usize][x as usize] == b'.') }
}
/// Rejection sampling over 32-byte VRF output; rehash only after all words reject.
pub fn room_gold(room: u8, randomness: &[u8; 32]) -> Result<u16> {
    let (min, max) = *ROOM_RANGES.get(room as usize).ok_or(GameError::ExtractionRoom)?;
    let span = (max - min + 1) as u64;
    let limit = u64::MAX - u64::MAX % span;
    let mut bytes = *randomness;
    loop {
        for word in bytes.chunks_exact(8) {
            let n = u64::from_le_bytes(word.try_into().unwrap());
            if n < limit { return Ok(min + (n % span) as u16); }
        }
        bytes = hashv(&[b"hextract:room-rejection:v2", &bytes]).to_bytes();
    }
}
impl StakedExtractionRun {
    pub fn terminal(&self) -> bool { matches!(self.phase, StakedPhase::Extracted | StakedPhase::Dead | StakedPhase::Forfeited | StakedPhase::Cancelled) }
    pub fn authorize_session(&mut self, signer:Pubkey, expires:i64, now:i64)->Result<()> {
        require!(signer!=Pubkey::default() && expires>now && expires<=now+240 && !self.terminal(),GameError::ExtractionSession);
        self.session_signer=signer; self.session_expires=expires; self.bump_nonce()
    }
    pub fn revoke_session(&mut self)->Result<()> {
        self.session_signer=Pubkey::default(); self.session_expires=0; self.bump_nonce()
    }
    pub fn cancel(&mut self,now:i64)->Result<()> {
        require!(self.phase==StakedPhase::Prepared && self.request_nonce==0 && self.outcome_count==0,GameError::ExtractionPhase);
        self.phase=StakedPhase::Cancelled; self.ended_at=now; self.payout=self.stake; self.bump_nonce()
    }
    pub fn forfeit(&mut self,now:i64)->Result<()> {
        require!(matches!(self.phase,StakedPhase::Active|StakedPhase::PendingLoot),GameError::ExtractionPhase);
        self.phase=StakedPhase::Forfeited; self.ended_at=now; self.pending_room=NO_ROOM; self.pending_slot=NO_ROOM;
        self.banked=0; self.payout=0; self.offer=ExtractionLoot::empty(); self.bump_nonce()
    }
    fn bump_nonce(&mut self) -> Result<()> { self.nonce = self.nonce.checked_add(1).ok_or(GameError::Overflow)?; Ok(()) }
    fn damage(&mut self, amount: u8, now: i64) {
        self.hp = self.hp.saturating_sub(amount);
        self.extract_started = 0;
        if self.hp == 0 { self.phase = StakedPhase::Dead; self.ended_at = now; self.banked = 0; self.payout = 0; self.offer = ExtractionLoot::empty(); }
    }
    fn collide(&mut self, now:i64) {
        if self.chamber!=NO_ROOM || self.hazard_ms<self.immune_until_ms || self.phase!=StakedPhase::Active {return;}
        let step=if now-self.started_at>=90 {650} else {900};
        let slime=[6,7,8,9,8,7][((self.hazard_ms/step)%6) as usize];
        let rest=if now-self.started_at>=90 {1600} else {2400};
        let spikes=self.hazard_ms%(rest+1800)>=rest+1200;
        let damage=if self.x==7&&self.y==4&&spikes {20}
            else if self.x==slime&&self.y==6 {10} else {0};
        if damage>0 {self.damage(damage,now);self.immune_until_ms=self.hazard_ms+1000;}
    }
    /// V2 has no run deadline. Catch-up is constant-bounded even after days offline.
    pub fn advance(&mut self, now: i64) -> Result<()> {
        require!(self.rules == STAKED_EXTRACTION_RULES, GameError::ExtractionRules);
        require!(now >= self.last_tick, GameError::ExtractionClock);
        if self.phase != StakedPhase::Active { return Ok(()); }
        if self.chamber != NO_ROOM { self.last_tick=now; return Ok(()); }
        let elapsed = (now - self.last_tick) as u64;
        if self.chamber == NO_ROOM && elapsed > 20 &&
            ((self.x == 7 && self.y == 4) || ((6..=9).contains(&self.x) && self.y == 6)) {
            self.damage(self.hp, now);
        } else {
            // At most 80 substeps. A player on a safe tile can skip arbitrarily long absences.
            let steps = elapsed.min(20) * 4;
            for _ in 0..steps {
                self.hazard_ms = self.hazard_ms.saturating_add(250);
                self.collide(now);
                if self.terminal() { break; }
            }
            if elapsed > 20 { self.hazard_ms = self.hazard_ms.saturating_add((elapsed - 20) * 1000); }
        }
        self.last_tick = now;
        Ok(())
    }
    fn can_open(&self) -> bool {
        self.chamber < 6 && self.outcome_count < 3 && self.opened & (1 << self.chamber) == 0 &&
        self.offer.room == NO_ROOM && adjacent((self.x, self.y), (12, 2))
    }
    fn record(&mut self, room: u8, kind: RoomOutcomeKind, randomness: [u8; 32], gold: u16, request_nonce: u64) -> Result<()> {
        require!(self.outcome_count < 3, GameError::ExtractionRoom);
        self.outcomes[self.outcome_count as usize] = StakedRoomOutcome { room, kind, randomness, gold, request_nonce };
        self.outcome_count += 1;
        self.opened |= 1 << room;
        Ok(())
    }
    pub fn total(&self) -> Result<u16> {
        let mut seen = 0u8;
        let mut sum = 0u16;
        for item in self.items {
            if item.room == NO_ROOM { require!(item.value == 0, GameError::ExtractionScore); continue; }
            require!(item.room < 6 && seen & (1 << item.room) == 0, GameError::ExtractionScore);
            let proof = self.outcomes[..self.outcome_count as usize].iter().find(|o| o.room == item.room && o.kind == RoomOutcomeKind::Loot).ok_or(GameError::ExtractionScore)?;
            require!(proof.gold == item.value && room_gold(item.room, &proof.randomness)? == item.value, GameError::ExtractionScore);
            seen |= 1 << item.room;
            sum = sum.checked_add(item.value).ok_or(GameError::Overflow)?;
        }
        Ok(sum)
    }
    pub fn verify(&self) -> Result<()> {
        require!(self.rules == STAKED_EXTRACTION_RULES && self.outcome_count <= 3 && self.opened.count_ones() == self.outcome_count as u32, GameError::ExtractionScore);
        let mut mask = 0u8;
        let mut last_request = 0u64;
        for proof in &self.outcomes[..self.outcome_count as usize] {
            require!(proof.room < 6 && mask & (1 << proof.room) == 0, GameError::ExtractionScore);
            mask |= 1 << proof.room;
            if proof.kind == RoomOutcomeKind::Loot {
                require!(proof.request_nonce > last_request && room_gold(proof.room, &proof.randomness)? == proof.gold, GameError::ExtractionScore);
                last_request = proof.request_nonce;
            } else {
                require!(matches!((proof.kind,proof.room),
                    (RoomOutcomeKind::Heal,2) |
                    (RoomOutcomeKind::FailedChallenge,1|5) |
                    (RoomOutcomeKind::CurseDeath,_)),GameError::ExtractionScore);
                require!(proof.gold == 0 && proof.randomness == [0;32] && proof.request_nonce == 0, GameError::ExtractionScore);
            }
        }
        require!(mask == self.opened, GameError::ExtractionScore);
        let gold = if self.phase == StakedPhase::Extracted { self.total()? } else { 0 };
        let expected = if self.phase == StakedPhase::Cancelled { self.stake }
            else { extraction_return(self.stake, gold, self.phase == StakedPhase::Extracted)? };
        require!(self.banked == gold && self.payout == expected, GameError::ExtractionScore);
        Ok(())
    }
    pub fn apply(&mut self, nonce: u64, action: ExtractionCommand, now: i64) -> Result<()> {
        require!(self.nonce == nonce && !self.terminal() && self.phase != StakedPhase::PendingLoot, GameError::ExtractionNonce);
        self.advance(now)?;
        if self.terminal() { return self.bump_nonce(); }
        if matches!(action, ExtractionCommand::Start) {
            require!(self.phase == StakedPhase::Prepared, GameError::ExtractionPhase);
            self.phase = StakedPhase::Active; self.started_at = now; self.last_tick = now;
            return self.bump_nonce();
        }
        require!(self.phase == StakedPhase::Active, GameError::ExtractionPhase);
        match action {
            ExtractionCommand::Move { path } => {
                require!(!path.is_empty() && path.len() <= 64 && self.offer.room == NO_ROOM && self.challenge_room == NO_ROOM, GameError::ExtractionPath);
                if self.last_move_second != now { self.last_move_second = now; self.moves_this_second = 0; }
                require!(self.moves_this_second as usize + path.len() <= 4, GameError::ExtractionSpeed);
                for direction in path {
                    let (dx,dy) = match direction { 0 => (0,-1), 1 => (1,0), 2 => (0,1), 3 => (-1,0), _ => return err!(GameError::ExtractionPath) };
                    let x = (self.x as i16 + dx) as u8; let y = (self.y as i16 + dy) as u8;
                    require!(walkable(self.chamber,x,y), GameError::ExtractionPath);
                    self.x=x; self.y=y; self.moves_this_second+=1; self.extract_started=0;
                    self.collide(now);
                    if self.terminal(){break;}
                }
            }
            ExtractionCommand::Enter {room} => {
                require!(room < 6 && self.chamber == NO_ROOM && self.offer.room == NO_ROOM && self.outcome_count < 3 && self.opened & (1 << room) == 0 && adjacent((self.x,self.y),ROOM_POSITIONS[room as usize]), GameError::ExtractionRoom);
                self.arena_x=self.x; self.arena_y=self.y; self.chamber=room; self.x=2; self.y=7; self.extract_started=0;
            }
            ExtractionCommand::Leave => {
                require!(self.chamber != NO_ROOM && self.offer.room == NO_ROOM && self.challenge_room == NO_ROOM && adjacent((self.x,self.y),(1,7)), GameError::ExtractionRoom);
                self.chamber=NO_ROOM; self.x=self.arena_x; self.y=self.arena_y; self.immune_until_ms=self.hazard_ms+1000;
            }
            ExtractionCommand::BeginChallenge => {
                require!((self.chamber==1 || self.chamber==5) && self.can_open() && self.challenge_room==NO_ROOM, GameError::ExtractionChallenge);
                self.challenge_room=self.chamber; self.challenge_started=now;
            }
            ExtractionCommand::Open {heal} => {
                require!(self.can_open() && heal && self.chamber==2, GameError::ExtractionRoom);
                let room=self.chamber; self.damage(if self.cursed {15} else {0},now); self.cursed=false;
                if self.terminal() { self.record(room,RoomOutcomeKind::CurseDeath,[0;32],0,0)?; }
                else { self.hp=self.hp.saturating_add(30).min(100); self.record(room,RoomOutcomeKind::Heal,[0;32],0,0)?; }
            }
            ExtractionCommand::ChooseItem {slot} => {
                require!(self.offer.room!=NO_ROOM && (slot<2 || slot==NO_ROOM), GameError::ExtractionInventory);
                if slot<2 { self.items[slot as usize]=self.offer; } self.offer=ExtractionLoot::empty();
            }
            ExtractionCommand::BeginExtract => {
                require!(self.chamber==NO_ROOM && self.offer.room==NO_ROOM && adjacent((self.x,self.y),(14,8)) && self.extract_started==0, GameError::ExtractionPortal);
                self.extract_started=now;
            }
            ExtractionCommand::CancelExtract => { self.extract_started=0; }
            ExtractionCommand::FinishExtract => {
                require!(self.extract_started>0 && now>=self.extract_started+2 && self.chamber==NO_ROOM && self.offer.room==NO_ROOM && adjacent((self.x,self.y),(14,8)), GameError::ExtractionPortal);
                self.banked=self.total()?; self.payout=extraction_return(self.stake,self.banked,true)?; self.phase=StakedPhase::Extracted; self.ended_at=now; self.extract_started=0;
            }
            ExtractionCommand::Observe => {}
            ExtractionCommand::Start => unreachable!(),
        }
        self.bump_nonce()
    }
    pub fn prepare_open(&mut self, nonce: u64, now: i64) -> Result<bool> {
        require!(nonce==self.nonce && self.phase==StakedPhase::Active, GameError::ExtractionNonce);
        self.advance(now)?;
        if self.terminal() { self.bump_nonce()?; return Ok(false); }
        require!(self.phase==StakedPhase::Active && self.can_open(), GameError::ExtractionRoom);
        let room=self.chamber;
        let success = if room==1 || room==5 {
            require!(self.challenge_room==room && now>self.challenge_started, GameError::ExtractionChallenge);
            (now-self.challenge_started)%2==1
        } else { true };
        self.challenge_room=NO_ROOM; self.challenge_started=0;
        if self.cursed { self.cursed=false; self.damage(15,now); }
        if self.terminal() { self.record(room,RoomOutcomeKind::CurseDeath,[0;32],0,0)?; self.bump_nonce()?; return Ok(false); }
        if !success { self.damage(if room==1 {20} else {35},now); self.record(room,RoomOutcomeKind::FailedChallenge,[0;32],0,0)?; self.bump_nonce()?; return Ok(false); }
        self.request_nonce=self.request_nonce.checked_add(1).ok_or(GameError::Overflow)?;
        self.pending_room=room; self.pending_slot=self.outcome_count;
        self.phase=StakedPhase::PendingLoot; self.bump_nonce()?;
        Ok(true)
    }
    pub fn resolve(&mut self, randomness: [u8;32], request_nonce: u64, room: u8, slot: u8, now:i64) -> Result<()> {
        require!(self.phase==StakedPhase::PendingLoot && self.request_nonce==request_nonce && self.pending_room==room && self.pending_slot==slot && self.outcome_count==slot && room<6 && self.opened & (1<<room)==0, GameError::Request);
        let gold=room_gold(room,&randomness)?;
        self.record(room,RoomOutcomeKind::Loot,randomness,gold,request_nonce)?;
        let item=ExtractionLoot {room,value:gold};
        if let Some(empty)=self.items.iter_mut().find(|i| i.room==NO_ROOM) { *empty=item; } else { self.offer=item; }
        self.cursed=room==3; self.pending_room=NO_ROOM; self.pending_slot=NO_ROOM;
        self.phase=StakedPhase::Active; self.last_tick=now; // A delayed callback never accrues pending hazards.
        self.bump_nonce()
    }
}

pub fn create_staked_extraction(ctx: Context<CreateStakedExtraction>, index: u64, stake: u64) -> Result<()> {
    require!((100..=10_000).contains(&stake), GameError::Stake);
    let player=&mut ctx.accounts.player; let house=&mut ctx.accounts.house;
    require!(!player.active && player.next_index==index, GameError::ActiveWager);
    require!(player.balance>=stake, GameError::Balance);
    let reserve=extraction_reserve(stake)?;
    let new_balance=house.balance.checked_add(stake).ok_or(GameError::Overflow)?;
    let new_reserved=house.reserved.checked_add(reserve).ok_or(GameError::Overflow)?;
    require!(new_balance>=new_reserved, GameError::Reserves);
    house.balance=new_balance; house.reserved=new_reserved;
    player.balance-=stake; player.active=true; player.active_index=index;
    player.next_index=index.checked_add(1).ok_or(GameError::Overflow)?;
    ctx.accounts.ticket.set_inner(StakedExtractionTicket {authority:player.authority,index,stake,reserve,settled:false,payout:0,bump:ctx.bumps.ticket});
    ctx.accounts.run.set_inner(StakedExtractionRun {
        authority:player.authority,index,rules:STAKED_EXTRACTION_RULES,stake,phase:StakedPhase::Prepared,
        x:1,y:1,chamber:NO_ROOM,arena_x:1,arena_y:1,hp:100,opened:0,cursed:false,
        items:[ExtractionLoot::empty();2],offer:ExtractionLoot::empty(),outcomes:[StakedRoomOutcome::empty();3],outcome_count:0,
        pending_room:NO_ROOM,pending_slot:NO_ROOM,request_nonce:0,nonce:0,session_signer:Pubkey::default(),session_expires:0,
        started_at:0,ended_at:0,last_tick:0,hazard_ms:0,immune_until_ms:0,last_move_second:0,moves_this_second:0,
        challenge_room:NO_ROOM,challenge_started:0,extract_started:0,banked:0,payout:0,bump:ctx.bumps.run,
    });
    Ok(())
}
pub fn delegate_staked_extraction(ctx: Context<DelegateStakedExtraction>, index:u64) -> Result<()> {
    {
        let data=ctx.accounts.run.try_borrow_data()?; let mut slice=data.as_ref();
        let run=StakedExtractionRun::try_deserialize(&mut slice)?;
        require!(run.phase==StakedPhase::Prepared && run.authority==ctx.accounts.authority.key(),GameError::ExtractionPhase);
    }
    ctx.accounts.delegate_run(&ctx.accounts.authority,&[STAKED_RUN_SEED,ctx.accounts.authority.key.as_ref(),&index.to_le_bytes()],DelegateConfig::default())?;
    Ok(())
}
pub fn authorize_staked_extraction(ctx: Context<WalletStakedExtraction>, _index:u64, signer:Pubkey, expires:i64) -> Result<()> {
    let now=Clock::get()?.unix_timestamp;
    ctx.accounts.run.authorize_session(signer,expires,now)
}
pub fn revoke_staked_extraction(ctx: Context<WalletStakedExtraction>, _index:u64) -> Result<()> {
    ctx.accounts.run.revoke_session()
}
pub fn action_staked_extraction(ctx: Context<UpdateStakedExtraction>, _index:u64, nonce:u64, action:ExtractionCommand) -> Result<()> {
    let now=Clock::get()?.unix_timestamp;
    require!(ctx.accounts.signer.key()==ctx.accounts.run.authority || (ctx.accounts.signer.key()==ctx.accounts.run.session_signer && now<ctx.accounts.run.session_expires),GameError::ExtractionSession);
    ctx.accounts.run.apply(nonce,action,now)
}
pub fn request_staked_loot(ctx: Context<RequestStakedLoot>, index:u64, nonce:u64) -> Result<()> {
    let now=Clock::get()?.unix_timestamp;
    let run=&mut ctx.accounts.run;
    require!(ctx.accounts.signer.key()==run.authority || (ctx.accounts.signer.key()==run.session_signer && now<run.session_expires),GameError::ExtractionSession);
    if !run.prepare_open(nonce,now)? { return Ok(()); }
    let seed=hashv(&[b"hextract:staked-room:v2",run.key().as_ref(),&run.request_nonce.to_le_bytes()]).to_bytes();
    let mut args=index.to_le_bytes().to_vec();
    args.extend_from_slice(&run.request_nonce.to_le_bytes()); args.push(run.pending_room); args.push(run.pending_slot);
    let ix=create_request_scoped_randomness_ix(RequestRandomnessParams {
        payer:ctx.accounts.signer.key(),oracle_queue:ctx.accounts.oracle_queue.key(),callback_program_id:crate::ID,
        callback_discriminator:crate::instruction::ResolveStakedLoot::DISCRIMINATOR.to_vec(),caller_seed:seed,
        accounts_metas:Some(vec![SerializableAccountMeta {pubkey:run.key(),is_signer:false,is_writable:true}]),callback_args:Some(args),
    });
    ctx.accounts.invoke_signed_vrf(&ctx.accounts.signer.to_account_info(),&ix)?;
    Ok(())
}
pub fn resolve_staked_loot_handler(ctx: Context<ResolveStakedLoot>, randomness:[u8;32], _index:u64, request_nonce:u64, room:u8, slot:u8) -> Result<()> {
    ctx.accounts.run.resolve(randomness,request_nonce,room,slot,Clock::get()?.unix_timestamp)
}
pub fn cancel_staked_extraction(ctx: Context<WalletStakedExtraction>, _index:u64) -> Result<()> {
    ctx.accounts.run.cancel(Clock::get()?.unix_timestamp)
}
pub fn forfeit_staked_extraction(ctx: Context<WalletStakedExtraction>, _index:u64) -> Result<()> {
    ctx.accounts.run.forfeit(Clock::get()?.unix_timestamp)
}
pub fn finalize_staked_extraction(ctx: Context<FinalizeStakedExtraction>, _index:u64) -> Result<()> {
    require!(ctx.accounts.run.terminal(),GameError::ExtractionPhase);
    ctx.accounts.run.verify()?;
    ctx.accounts.run.exit(&crate::ID)?;
    MagicIntentBundleBuilder::new(ctx.accounts.authority.to_account_info(),ctx.accounts.magic_context.to_account_info(),ctx.accounts.magic_program.to_account_info())
        .commit_and_undelegate(&[ctx.accounts.run.to_account_info()]).build_and_invoke()?;
    Ok(())
}
pub fn collect_staked_extraction(ctx: Context<CollectStakedExtraction>, index:u64) -> Result<()> {
    let run=&ctx.accounts.run; let ticket=&mut ctx.accounts.ticket;
    require!(run.terminal() && !ticket.settled && run.index==index && ticket.index==index && ticket.stake==run.stake && ticket.reserve==extraction_reserve(run.stake)?,GameError::ExtractionScore);
    run.verify()?;
    let player=&mut ctx.accounts.player; let house=&mut ctx.accounts.house;
    require!(player.active && player.active_index==index && run.payout<=ticket.reserve,GameError::Reserves);
    house.balance=house.balance.checked_sub(run.payout).ok_or(GameError::Reserves)?;
    house.reserved=house.reserved.checked_sub(ticket.reserve).ok_or(GameError::Reserves)?;
    require!(house.balance>=house.reserved,GameError::Reserves);
    player.balance=player.balance.checked_add(run.payout).ok_or(GameError::Overflow)?;
    player.active=false; ticket.settled=true; ticket.payout=run.payout;
    ctx.accounts.receipt.set_inner(StakedExtractionReceipt {authority:run.authority,run:run.key(),index,rules:run.rules,stake:run.stake,banked:run.banked,payout:run.payout,phase:run.phase,ended_at:run.ended_at,bump:ctx.bumps.receipt});
    Ok(())
}

#[derive(Accounts)]
#[instruction(index:u64)]
pub struct CreateStakedExtraction<'info> {
    #[account(mut,seeds=[HUNT_HOUSE_SEED],bump=house.bump)] pub house: Account<'info,HuntHouse>,
    #[account(mut,seeds=[HUNT_PLAYER_SEED,authority.key().as_ref()],bump=player.bump,has_one=authority)] pub player: Account<'info,HuntPlayer>,
    #[account(init,payer=authority,space=8+StakedExtractionTicket::INIT_SPACE,seeds=[STAKED_TICKET_SEED,authority.key().as_ref(),&index.to_le_bytes()],bump)] pub ticket: Account<'info,StakedExtractionTicket>,
    #[account(init,payer=authority,space=8+StakedExtractionRun::INIT_SPACE,seeds=[STAKED_RUN_SEED,authority.key().as_ref(),&index.to_le_bytes()],bump)] pub run: Account<'info,StakedExtractionRun>,
    #[account(mut)] pub authority: Signer<'info>,
    pub system_program: Program<'info,System>,
}
#[delegate]
#[derive(Accounts)]
#[instruction(index:u64)]
pub struct DelegateStakedExtraction<'info> {
    #[account(mut)] pub authority: Signer<'info>,
    /// CHECK: The PDA is constrained by versioned seeds and decoded before delegation.
    #[account(mut, del, seeds = [STAKED_RUN_SEED, authority.key().as_ref(), &index.to_le_bytes()], bump)]
    pub run: UncheckedAccount<'info>,
}
#[derive(Accounts)]
#[instruction(index:u64)]
pub struct WalletStakedExtraction<'info> {
    #[account(mut,seeds=[STAKED_RUN_SEED,authority.key().as_ref(),&index.to_le_bytes()],bump=run.bump,has_one=authority)] pub run: Account<'info,StakedExtractionRun>,
    pub authority: Signer<'info>,
}
#[derive(Accounts,Session)]
#[instruction(index:u64)]
pub struct UpdateStakedExtraction<'info> {
    #[account(mut,seeds=[STAKED_RUN_SEED,run.authority.as_ref(),&index.to_le_bytes()],bump=run.bump)] pub run: Account<'info,StakedExtractionRun>,
    #[session(signer=signer,authority=run.authority)] pub session_token: Option<Account<'info,SessionTokenV2>>,
    #[account(constraint=signer.key()==run.authority || signer.key()==run.session_signer)] pub signer: Signer<'info>,
}
#[vrf]
#[derive(Accounts,Session)]
#[instruction(index:u64)]
pub struct RequestStakedLoot<'info> {
    #[account(mut,seeds=[STAKED_RUN_SEED,run.authority.as_ref(),&index.to_le_bytes()],bump=run.bump)] pub run: Account<'info,StakedExtractionRun>,
    #[session(signer=signer,authority=run.authority)] pub session_token: Option<Account<'info,SessionTokenV2>>,
    #[account(mut,constraint=signer.key()==run.authority || signer.key()==run.session_signer)] pub signer: Signer<'info>,
    /// CHECK: Only the documented MagicBlock queues are accepted.
    #[account(mut,constraint=oracle_queue.key()==vrf::consts::DEFAULT_EPHEMERAL_QUEUE || oracle_queue.key()==vrf::consts::DEFAULT_QUEUE)] pub oracle_queue: UncheckedAccount<'info>,
}
#[vrf_callback]
#[derive(Accounts)]
#[instruction(randomness:[u8;32],index:u64)]
pub struct ResolveStakedLoot<'info> {
    #[account(mut,seeds=[STAKED_RUN_SEED,run.authority.as_ref(),&index.to_le_bytes()],bump=run.bump)] pub run: Account<'info,StakedExtractionRun>,
}
#[commit]
#[derive(Accounts)]
#[instruction(index:u64)]
pub struct FinalizeStakedExtraction<'info> {
    #[account(mut)] pub authority: Signer<'info>,
    #[account(mut,seeds=[STAKED_RUN_SEED,authority.key().as_ref(),&index.to_le_bytes()],bump=run.bump,has_one=authority)] pub run: Account<'info,StakedExtractionRun>,
}
#[derive(Accounts)]
#[instruction(index:u64)]
pub struct CollectStakedExtraction<'info> {
    #[account(mut,seeds=[HUNT_HOUSE_SEED],bump=house.bump)] pub house: Account<'info,HuntHouse>,
    #[account(mut,seeds=[HUNT_PLAYER_SEED,authority.key().as_ref()],bump=player.bump,has_one=authority)] pub player: Account<'info,HuntPlayer>,
    #[account(mut,seeds=[STAKED_TICKET_SEED,authority.key().as_ref(),&index.to_le_bytes()],bump=ticket.bump,has_one=authority)] pub ticket: Account<'info,StakedExtractionTicket>,
    #[account(seeds=[STAKED_RUN_SEED,authority.key().as_ref(),&index.to_le_bytes()],bump=run.bump,has_one=authority)] pub run: Account<'info,StakedExtractionRun>,
    #[account(init,payer=authority,space=8+StakedExtractionReceipt::INIT_SPACE,seeds=[STAKED_RECEIPT_SEED,run.key().as_ref()],bump)] pub receipt: Account<'info,StakedExtractionReceipt>,
    #[account(mut)] pub authority: Signer<'info>,
    pub system_program: Program<'info,System>,
}
