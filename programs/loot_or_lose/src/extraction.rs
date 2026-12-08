//! Isolated extraction competition rules. No hunt balance, allocation or account is touched.
use crate::{GameError, MAP};
use anchor_lang::prelude::*;
use ephemeral_rollups_sdk::{
    anchor::{commit, delegate},
    cpi::DelegateConfig,
    ephem::{FoldableIntentBuilder, MagicIntentBundleBuilder},
};
use session_keys::{Session, SessionTokenV2};
use solana_sha256_hasher::hashv;

pub const EXTRACTION_EVENT_SEED: &[u8] = b"extract-event-v1";
pub const EXTRACTION_ENTRY_SEED: &[u8] = b"extract-entry-v1";
pub const EXTRACTION_RUN_SEED: &[u8] = b"extract-run-v1";
pub const EXTRACTION_RECEIPT_SEED: &[u8] = b"extract-receipt-v1";
pub const EXTRACTION_RULES: u8 = 1;
pub const NO_ROOM: u8 = 255;
pub const ROOM_POSITIONS: [(u8, u8); 6] = [(4, 2), (3, 7), (8, 7), (8, 2), (12, 2), (12, 7)];
pub const ROOM_RANGES: [(u16, u16); 6] = [
    (20, 40),
    (45, 90),
    (15, 25),
    (80, 140),
    (10, 120),
    (150, 250),
];
pub const CHAMBER_MAPS: [[&[u8; 16]; 10]; 6] = [
    [
        b"################",
        b"#..............#",
        b"#..............#",
        b"#....#....#....#",
        b"#....#....#....#",
        b"#..............#",
        b"#..............#",
        b"#..............#",
        b"#..............#",
        b"################",
    ],
    [
        b"################",
        b"#..............#",
        b"#..............#",
        b"#..#########...#",
        b"#..........#...#",
        b"#..####....#...#",
        b"#.....#........#",
        b"#.....#........#",
        b"#..............#",
        b"################",
    ],
    [
        b"################",
        b"#..............#",
        b"#..............#",
        b"#....##..##....#",
        b"#....##..##....#",
        b"#..............#",
        b"#....##..##....#",
        b"#..............#",
        b"#..............#",
        b"################",
    ],
    [
        b"################",
        b"#..............#",
        b"#..............#",
        b"#..###.........#",
        b"#....#....###..#",
        b"#....#.........#",
        b"#....#####.....#",
        b"#..............#",
        b"#..............#",
        b"################",
    ],
    [
        b"################",
        b"#..............#",
        b"#..............#",
        b"#..###...###...#",
        b"#....#.....#...#",
        b"#....#.....#...#",
        b"#..###...###...#",
        b"#..............#",
        b"#..............#",
        b"################",
    ],
    [
        b"################",
        b"#..............#",
        b"#..............#",
        b"#..#########...#",
        b"#..........#...#",
        b"#..#####...#...#",
        b"#......#.......#",
        b"#......#.......#",
        b"#..............#",
        b"################",
    ],
];
#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, Debug, InitSpace)]
pub enum ExtractionPhase {
    Prepared,
    Active,
    Extracted,
    Dead,
    TimedOut,
}
#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, InitSpace, Debug, PartialEq, Eq)]
pub struct ExtractionLoot {
    pub room: u8,
    pub value: u16,
}
impl ExtractionLoot {
    pub fn empty() -> Self {
        Self {
            room: NO_ROOM,
            value: 0,
        }
    }
}
#[account]
#[derive(InitSpace)]
pub struct ExtractionEvent {
    pub organizer: Pubkey,
    pub index: u64,
    pub seed: [u8; 32],
    pub starts_at: i64,
    pub ends_at: i64,
    pub rules: u8,
    pub bump: u8,
}
#[account]
#[derive(InitSpace)]
pub struct ExtractionEntry {
    pub event: Pubkey,
    pub player: Pubkey,
    pub consumed: bool,
    pub bump: u8,
}
#[account]
#[derive(InitSpace)]
pub struct ExtractionCompetitionRun {
    pub authority: Pubkey,
    pub event: Pubkey,
    pub organizer: Pubkey,
    pub seed: [u8; 32],
    pub rules: u8,
    pub event_starts: i64,
    pub event_ends: i64,
    pub phase: ExtractionPhase,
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
    pub rewards: [u16; 6],
    pub started_at: i64,
    pub ended_at: i64,
    pub last_tick: i64,
    pub hazard_ms: u32,
    pub immune_until_ms: u32,
    pub last_move_second: i64,
    pub moves_this_second: u8,
    pub challenge_room: u8,
    pub challenge_started: i64,
    pub extract_started: i64,
    pub nonce: u64,
    pub session_signer: Pubkey,
    pub session_expires: i64,
    pub banked: u16,
    pub bump: u8,
}
#[account]
#[derive(InitSpace)]
pub struct ExtractionReceipt {
    pub event: Pubkey,
    pub authority: Pubkey,
    pub run: Pubkey,
    pub rules: u8,
    pub phase: ExtractionPhase,
    pub banked: u16,
    pub elapsed_ms: u32,
    pub ended_at: i64,
    pub opened: u8,
    pub bump: u8,
}
#[derive(AnchorSerialize, AnchorDeserialize, Clone, Debug)]
pub enum ExtractionCommand {
    Start,
    Move { path: Vec<u8> },
    Enter { room: u8 },
    Leave,
    BeginChallenge,
    Open { heal: bool },
    ChooseItem { slot: u8 },
    BeginExtract,
    CancelExtract,
    FinishExtract,
    Observe,
}
fn adjacent(a: (u8, u8), b: (u8, u8)) -> bool {
    a.0.abs_diff(b.0) as u16 + a.1.abs_diff(b.1) as u16 <= 1
}
fn walkable(room: u8, x: u8, y: u8) -> bool {
    if x >= 16 || y >= 10 {
        return false;
    }
    if room == NO_ROOM {
        MAP[y as usize][x as usize] == b'.'
    } else {
        CHAMBER_MAPS
            .get(room as usize)
            .is_some_and(|map| map[y as usize][x as usize] == b'.')
    }
}
pub fn extraction_rewards(seed: &[u8; 32]) -> Result<[u16; 6]> {
    let mut rewards = [0; 6];
    for (room, (min, max)) in ROOM_RANGES.iter().enumerate() {
        let span = (*max - *min + 1) as u64;
        let limit = (1u64 << 32) - ((1u64 << 32) % span);
        let mut found = false;
        for counter in 0u16..1024 {
            let bytes = hashv(&[
                b"hextract:competition:v1",
                seed,
                &[room as u8],
                &counter.to_le_bytes(),
            ])
            .to_bytes();
            let value = u32::from_be_bytes(bytes[..4].try_into().unwrap()) as u64;
            if value < limit {
                rewards[room] = *min + (value % span) as u16;
                found = true;
                break;
            }
        }
        require!(found, GameError::ExtractionSeed);
    }
    Ok(rewards)
}
impl ExtractionCompetitionRun {
    pub fn terminal(&self) -> bool {
        matches!(
            self.phase,
            ExtractionPhase::Extracted | ExtractionPhase::Dead | ExtractionPhase::TimedOut
        )
    }
    fn damage(&mut self, amount: u8, now: i64) {
        self.hp = self.hp.saturating_sub(amount);
        self.extract_started = 0;
        if self.hp == 0 {
            self.phase = ExtractionPhase::Dead;
            self.ended_at = now;
            self.banked = 0;
            self.offer = ExtractionLoot::empty();
        }
    }
    fn collide(&mut self, now: i64) {
        if self.chamber != NO_ROOM
            || self.hazard_ms < self.immune_until_ms
            || self.phase != ExtractionPhase::Active
        {
            return;
        }
        let elapsed = now - self.started_at;
        let step = if elapsed >= 90 { 650 } else { 900 };
        let slime = [6, 7, 8, 9, 8, 7][((self.hazard_ms / step) % 6) as usize];
        let rest = if elapsed >= 90 { 1600 } else { 2400 };
        let spikes = self.hazard_ms % (rest + 1800) >= rest + 1200;
        let damage = if self.x == 7 && self.y == 4 && spikes {
            20
        } else if self.x == slime && self.y == 6 {
            10
        } else {
            0
        };
        if damage > 0 {
            self.damage(damage, now);
            self.immune_until_ms = self.hazard_ms + 1000;
        }
    }
    /// Chain time only. No browser pause, reload grace or elapsed-time claims.
    pub fn advance(&mut self, now: i64) -> Result<()> {
        require!(self.rules == EXTRACTION_RULES, GameError::ExtractionRules);
        require!(now >= self.last_tick, GameError::ExtractionClock);
        if self.phase != ExtractionPhase::Active {
            return Ok(());
        }
        let until = now.min(self.started_at + 180);
        while self.last_tick < until && self.phase == ExtractionPhase::Active {
            self.last_tick += 1;
            if self.last_tick >= self.started_at + 180 {
                self.phase = ExtractionPhase::TimedOut;
                self.ended_at = self.started_at + 180;
                self.banked = 0;
                self.extract_started = 0;
                self.offer = ExtractionLoot::empty();
                break;
            }
            if self.chamber == NO_ROOM {
                // Four deterministic substeps, including while the client is disconnected.
                for _ in 0..4 {
                    self.hazard_ms += 250;
                    self.collide(self.last_tick);
                    if self.terminal() {
                        break;
                    }
                }
            }
        }
        Ok(())
    }
    pub fn total(&self) -> Result<u16> {
        let mut seen = 0u8;
        let mut total = 0u16;
        for item in self.items {
            if item.room == NO_ROOM {
                require!(item.value == 0, GameError::ExtractionScore);
                continue;
            }
            require!(
                (item.room as usize) < 6
                    && seen & (1 << item.room) == 0
                    && self.opened & (1 << item.room) != 0,
                GameError::ExtractionScore
            );
            require!(
                item.value == self.rewards[item.room as usize],
                GameError::ExtractionScore
            );
            seen |= 1 << item.room;
            total = total
                .checked_add(item.value)
                .ok_or(GameError::ExtractionScore)?;
        }
        Ok(total)
    }
    pub fn apply(&mut self, nonce: u64, action: ExtractionCommand, now: i64) -> Result<()> {
        require!(nonce == self.nonce, GameError::ExtractionNonce);
        require!(!self.terminal(), GameError::ExtractionPhase);
        self.advance(now)?;
        // Persist timeout/death even when the submitted action can no longer execute.
        if self.terminal() {
            self.nonce = self
                .nonce
                .checked_add(1)
                .ok_or(GameError::ExtractionNonce)?;
            return Ok(());
        }
        if matches!(action, ExtractionCommand::Start) {
            require!(
                self.phase == ExtractionPhase::Prepared
                    && now >= self.event_starts
                    && now <= self.event_ends - 180,
                GameError::ExtractionEvent
            );
            self.phase = ExtractionPhase::Active;
            self.started_at = now;
            self.last_tick = now;
        } else {
            require!(
                self.phase == ExtractionPhase::Active,
                GameError::ExtractionPhase
            );
            match action {
                ExtractionCommand::Move { path } => {
                    require!(
                        !path.is_empty()
                            && path.len() <= 64
                            && self.offer.room == NO_ROOM
                            && self.challenge_room == NO_ROOM,
                        GameError::ExtractionPath
                    );
                    if self.last_move_second != now {
                        self.last_move_second = now;
                        self.moves_this_second = 0;
                    }
                    require!(
                        (self.moves_this_second as usize) + path.len() <= 4,
                        GameError::ExtractionSpeed
                    );
                    for direction in path {
                        let (dx, dy) = match direction {
                            0 => (0, -1),
                            1 => (1, 0),
                            2 => (0, 1),
                            3 => (-1, 0),
                            _ => return err!(GameError::ExtractionPath),
                        };
                        let x = (self.x as i16 + dx) as u8;
                        let y = (self.y as i16 + dy) as u8;
                        require!(walkable(self.chamber, x, y), GameError::ExtractionPath);
                        self.x = x;
                        self.y = y;
                        self.moves_this_second += 1;
                        self.extract_started = 0;
                        self.collide(now);
                        if self.terminal() {
                            break;
                        }
                    }
                }
                ExtractionCommand::Enter { room } => {
                    require!(
                        (room as usize) < 6
                            && self.chamber == NO_ROOM
                            && self.offer.room == NO_ROOM
                            && self.opened.count_ones() < 3
                            && self.opened & (1 << room) == 0
                            && adjacent((self.x, self.y), ROOM_POSITIONS[room as usize]),
                        GameError::ExtractionRoom
                    );
                    self.arena_x = self.x;
                    self.arena_y = self.y;
                    self.chamber = room;
                    self.x = 2;
                    self.y = 7;
                    self.extract_started = 0;
                }
                ExtractionCommand::Leave => {
                    require!(
                        self.chamber != NO_ROOM
                            && self.offer.room == NO_ROOM
                            && self.challenge_room == NO_ROOM
                            && adjacent((self.x, self.y), (1, 7)),
                        GameError::ExtractionRoom
                    );
                    self.chamber = NO_ROOM;
                    self.x = self.arena_x;
                    self.y = self.arena_y;
                    self.immune_until_ms = self.hazard_ms + 1000;
                }
                ExtractionCommand::BeginChallenge => {
                    require!(
                        (self.chamber == 1 || self.chamber == 5)
                            && self.can_open()
                            && self.challenge_room == NO_ROOM,
                        GameError::ExtractionRoom
                    );
                    self.challenge_room = self.chamber;
                    self.challenge_started = now;
                }
                ExtractionCommand::Open { heal } => {
                    require!(self.can_open(), GameError::ExtractionRoom);
                    let room = self.chamber;
                    require!(!heal || room == 2, GameError::ExtractionRoom);
                    let success = if room == 1 || room == 5 {
                        require!(
                            self.challenge_room == room && now > self.challenge_started,
                            GameError::ExtractionChallenge
                        );
                        (now - self.challenge_started) % 2 == 1
                    } else {
                        true
                    };
                    self.challenge_room = NO_ROOM;
                    self.challenge_started = 0;
                    self.opened |= 1 << room;
                    if self.cursed {
                        self.cursed = false;
                        self.damage(15, now);
                    }
                    if self.terminal() {
                        return self.bump_nonce();
                    }
                    if !success {
                        self.damage(if room == 1 { 20 } else { 35 }, now);
                    } else if heal {
                        self.hp = (self.hp + 30).min(100);
                    } else {
                        self.cursed = room == 3;
                        let item = ExtractionLoot {
                            room,
                            value: self.rewards[room as usize],
                        };
                        if let Some(slot) = self.items.iter_mut().find(|item| item.room == NO_ROOM)
                        {
                            *slot = item;
                        } else {
                            self.offer = item;
                        }
                    }
                }
                ExtractionCommand::ChooseItem { slot } => {
                    require!(
                        self.offer.room != NO_ROOM && (slot < 2 || slot == NO_ROOM),
                        GameError::ExtractionInventory
                    );
                    if slot < 2 {
                        self.items[slot as usize] = self.offer;
                    }
                    self.offer = ExtractionLoot::empty();
                }
                ExtractionCommand::BeginExtract => {
                    require!(
                        self.chamber == NO_ROOM
                            && self.offer.room == NO_ROOM
                            && adjacent((self.x, self.y), (14, 8))
                            && self.extract_started == 0,
                        GameError::ExtractionPortal
                    );
                    self.extract_started = now;
                }
                ExtractionCommand::CancelExtract => {
                    self.extract_started = 0;
                }
                ExtractionCommand::FinishExtract => {
                    require!(
                        self.extract_started > 0
                            && now >= self.extract_started + 2
                            && self.chamber == NO_ROOM
                            && self.offer.room == NO_ROOM
                            && adjacent((self.x, self.y), (14, 8)),
                        GameError::ExtractionPortal
                    );
                    self.banked = self.total()?;
                    self.phase = ExtractionPhase::Extracted;
                    self.ended_at = now;
                    self.extract_started = 0;
                }
                ExtractionCommand::Observe => {}
                ExtractionCommand::Start => unreachable!(),
            }
        }
        self.bump_nonce()
    }
    fn can_open(&self) -> bool {
        self.chamber < 6
            && self.opened.count_ones() < 3
            && self.opened & (1 << self.chamber) == 0
            && self.offer.room == NO_ROOM
            && adjacent((self.x, self.y), (12, 2))
    }
    fn bump_nonce(&mut self) -> Result<()> {
        self.nonce = self
            .nonce
            .checked_add(1)
            .ok_or(GameError::ExtractionNonce)?;
        Ok(())
    }
}

pub fn create_extraction_event_handler(
    ctx: Context<CreateExtractionEvent>,
    index: u64,
    seed: [u8; 32],
    starts_at: i64,
    ends_at: i64,
) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    require!(
        starts_at >= now
            && ends_at > starts_at
            && ends_at
                .checked_sub(starts_at)
                .is_some_and(|duration| (180..=604800).contains(&duration)),
        GameError::ExtractionEvent
    );
    ctx.accounts.event.set_inner(ExtractionEvent {
        organizer: ctx.accounts.organizer.key(),
        index,
        seed,
        starts_at,
        ends_at,
        rules: EXTRACTION_RULES,
        bump: ctx.bumps.event,
    });
    Ok(())
}
pub fn register_extraction_handler(ctx: Context<RegisterExtraction>, player: Pubkey) -> Result<()> {
    require!(
        Clock::get()?.unix_timestamp <= ctx.accounts.event.ends_at - 180,
        GameError::ExtractionEvent
    );
    ctx.accounts.entry.set_inner(ExtractionEntry {
        event: ctx.accounts.event.key(),
        player,
        consumed: false,
        bump: ctx.bumps.entry,
    });
    Ok(())
}
pub fn create_extraction_handler(ctx: Context<CreateExtraction>) -> Result<()> {
    let e = &ctx.accounts.event;
    let now = Clock::get()?.unix_timestamp;
    require!(
        !ctx.accounts.entry.consumed && e.rules == EXTRACTION_RULES && now <= e.ends_at - 180,
        GameError::ExtractionEvent
    );
    ctx.accounts.entry.consumed = true;
    ctx.accounts.run.set_inner(ExtractionCompetitionRun {
        authority: ctx.accounts.authority.key(),
        event: e.key(),
        organizer: e.organizer,
        seed: e.seed,
        rules: e.rules,
        event_starts: e.starts_at,
        event_ends: e.ends_at,
        phase: ExtractionPhase::Prepared,
        x: 1,
        y: 1,
        chamber: NO_ROOM,
        arena_x: 1,
        arena_y: 1,
        hp: 100,
        opened: 0,
        cursed: false,
        items: [ExtractionLoot::empty(); 2],
        offer: ExtractionLoot::empty(),
        rewards: extraction_rewards(&e.seed)?,
        started_at: 0,
        ended_at: 0,
        last_tick: now,
        hazard_ms: 0,
        immune_until_ms: 1000,
        last_move_second: 0,
        moves_this_second: 0,
        challenge_room: NO_ROOM,
        challenge_started: 0,
        extract_started: 0,
        nonce: 0,
        session_signer: Pubkey::default(),
        session_expires: 0,
        banked: 0,
        bump: ctx.bumps.run,
    });
    Ok(())
}
pub fn delegate_extraction_handler(ctx: Context<DelegateExtraction>, event: Pubkey) -> Result<()> {
    {
        let info = ctx.accounts.run.try_borrow_data()?;
        let mut data = info.as_ref();
        let run = ExtractionCompetitionRun::try_deserialize(&mut data)?;
        require!(
            run.phase == ExtractionPhase::Prepared && run.authority == ctx.accounts.authority.key(),
            GameError::ExtractionPhase
        );
    }
    ctx.accounts.delegate_run(
        &ctx.accounts.authority,
        &[
            EXTRACTION_RUN_SEED,
            event.as_ref(),
            ctx.accounts.authority.key.as_ref(),
        ],
        DelegateConfig::default(),
    )?;
    Ok(())
}
pub fn authorize_extraction_handler(
    ctx: Context<WalletExtraction>,
    _event: Pubkey,
    signer: Pubkey,
    expires: i64,
) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    require!(
        signer != Pubkey::default() && expires > now && expires <= now + 240,
        GameError::ExtractionSession
    );
    ctx.accounts.run.session_signer = signer;
    ctx.accounts.run.session_expires = expires;
    ctx.accounts.run.bump_nonce()
}
pub fn revoke_extraction_handler(ctx: Context<WalletExtraction>, _event: Pubkey) -> Result<()> {
    ctx.accounts.run.session_signer = Pubkey::default();
    ctx.accounts.run.session_expires = 0;
    ctx.accounts.run.bump_nonce()
}
pub fn extraction_action_handler(
    ctx: Context<UpdateExtraction>,
    _event: Pubkey,
    nonce: u64,
    action: ExtractionCommand,
) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    require!(
        ctx.accounts.signer.key() == ctx.accounts.run.authority
            || (ctx.accounts.signer.key() == ctx.accounts.run.session_signer
                && now < ctx.accounts.run.session_expires),
        GameError::ExtractionSession
    );
    ctx.accounts.run.apply(nonce, action, now)
}
pub fn finalize_extraction_handler(ctx: Context<FinalizeExtraction>, _event: Pubkey) -> Result<()> {
    require!(ctx.accounts.run.terminal(), GameError::ExtractionPhase);
    ctx.accounts.run.exit(&crate::ID)?;
    MagicIntentBundleBuilder::new(
        ctx.accounts.authority.to_account_info(),
        ctx.accounts.magic_context.to_account_info(),
        ctx.accounts.magic_program.to_account_info(),
    )
    .commit_and_undelegate(&[ctx.accounts.run.to_account_info()])
    .build_and_invoke()?;
    Ok(())
}
pub fn settle_extraction_handler(ctx: Context<SettleExtraction>, _event: Pubkey) -> Result<()> {
    let r = &ctx.accounts.run;
    require!(
        r.rules == EXTRACTION_RULES
            && r.terminal()
            && r.ended_at >= r.started_at
            && r.ended_at <= r.started_at + 180,
        GameError::ExtractionPhase
    );
    require!(
        r.rewards == extraction_rewards(&r.seed)?
            && r.banked
                == if r.phase == ExtractionPhase::Extracted {
                    r.total()?
                } else {
                    0
                },
        GameError::ExtractionScore
    );
    ctx.accounts.receipt.set_inner(ExtractionReceipt {
        event: r.event,
        authority: r.authority,
        run: r.key(),
        rules: r.rules,
        phase: r.phase,
        banked: r.banked,
        elapsed_ms: ((r.ended_at - r.started_at) * 1000) as u32,
        ended_at: r.ended_at,
        opened: r.opened,
        bump: ctx.bumps.receipt,
    });
    Ok(())
}
#[derive(Accounts)]
#[instruction(index:u64)]
pub struct CreateExtractionEvent<'info> {
    #[account(init,payer=organizer,space=8+ExtractionEvent::INIT_SPACE,seeds=[EXTRACTION_EVENT_SEED,organizer.key().as_ref(),&index.to_le_bytes()],bump)]
    pub event: Account<'info, ExtractionEvent>,
    #[account(mut)]
    pub organizer: Signer<'info>,
    pub system_program: Program<'info, System>,
}
#[derive(Accounts)]
#[instruction(player:Pubkey)]
pub struct RegisterExtraction<'info> {
    #[account(has_one=organizer)]
    pub event: Account<'info, ExtractionEvent>,
    #[account(init,payer=organizer,space=8+ExtractionEntry::INIT_SPACE,seeds=[EXTRACTION_ENTRY_SEED,event.key().as_ref(),player.as_ref()],bump)]
    pub entry: Account<'info, ExtractionEntry>,
    #[account(mut)]
    pub organizer: Signer<'info>,
    pub system_program: Program<'info, System>,
}
#[derive(Accounts)]
pub struct CreateExtraction<'info> {
    pub event: Account<'info, ExtractionEvent>,
    #[account(mut,seeds=[EXTRACTION_ENTRY_SEED,event.key().as_ref(),authority.key().as_ref()],bump=entry.bump,has_one=event,constraint=entry.player==authority.key())]
    pub entry: Account<'info, ExtractionEntry>,
    #[account(init,payer=authority,space=8+ExtractionCompetitionRun::INIT_SPACE,seeds=[EXTRACTION_RUN_SEED,event.key().as_ref(),authority.key().as_ref()],bump)]
    pub run: Account<'info, ExtractionCompetitionRun>,
    #[account(mut)]
    pub authority: Signer<'info>,
    pub system_program: Program<'info, System>,
}
#[delegate]
#[derive(Accounts)]
#[instruction(event:Pubkey)]
pub struct DelegateExtraction<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,
    /// CHECK: PDA constrained, deserialized and checked before delegation.
    #[account(mut, del, seeds = [EXTRACTION_RUN_SEED, event.as_ref(), authority.key().as_ref()], bump)]
    pub run: UncheckedAccount<'info>,
}
#[derive(Accounts, Session)]
#[instruction(event:Pubkey)]
pub struct UpdateExtraction<'info> {
    #[account(mut,seeds=[EXTRACTION_RUN_SEED,event.as_ref(),run.authority.as_ref()],bump=run.bump,constraint=run.event==event)]
    pub run: Account<'info, ExtractionCompetitionRun>,
    #[session(signer=signer,authority=run.authority)]
    pub session_token: Option<Account<'info, SessionTokenV2>>,
    pub signer: Signer<'info>,
}
#[derive(Accounts)]
#[instruction(event:Pubkey)]
pub struct WalletExtraction<'info> {
    #[account(mut,seeds=[EXTRACTION_RUN_SEED,event.as_ref(),authority.key().as_ref()],bump=run.bump,has_one=authority,constraint=run.event==event)]
    pub run: Account<'info, ExtractionCompetitionRun>,
    pub authority: Signer<'info>,
}
#[commit]
#[derive(Accounts)]
#[instruction(event:Pubkey)]
pub struct FinalizeExtraction<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,
    #[account(mut,seeds=[EXTRACTION_RUN_SEED,event.as_ref(),authority.key().as_ref()],bump=run.bump,has_one=authority,constraint=run.event==event)]
    pub run: Account<'info, ExtractionCompetitionRun>,
}
#[derive(Accounts)]
#[instruction(event:Pubkey)]
pub struct SettleExtraction<'info> {
    // Account<T> rejects base-layer accounts still owned by the delegation program.
    #[account(seeds=[EXTRACTION_RUN_SEED,event.as_ref(),authority.key().as_ref()],bump=run.bump,has_one=authority,constraint=run.event==event)]
    pub run: Account<'info, ExtractionCompetitionRun>,
    #[account(init,payer=authority,space=8+ExtractionReceipt::INIT_SPACE,seeds=[EXTRACTION_RECEIPT_SEED,run.key().as_ref()],bump)]
    pub receipt: Account<'info, ExtractionReceipt>,
    #[account(mut)]
    pub authority: Signer<'info>,
    pub system_program: Program<'info, System>,
}
