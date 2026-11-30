use anchor_lang::{
    prelude::{Clock, Pubkey},
    solana_program::instruction::Instruction,
    AccountDeserialize, AccountSerialize, InstructionData, ToAccountMetas,
};
use litesvm::LiteSVM;
use loot_or_lose::{accounts, extraction::*, instruction};
use solana_keypair::Keypair;
use solana_message::{Message, VersionedMessage};
use solana_signer::Signer;
use solana_transaction::versioned::VersionedTransaction;

fn send(
    svm: &mut LiteSVM,
    payer: &Keypair,
    data: impl InstructionData,
    metas: impl ToAccountMetas,
) -> bool {
    svm.expire_blockhash();
    let ix = Instruction::new_with_bytes(
        loot_or_lose::id(),
        &data.data(),
        metas.to_account_metas(None),
    );
    let message =
        Message::new_with_blockhash(&[ix], Some(&payer.pubkey()), &svm.latest_blockhash());
    let tx = VersionedTransaction::try_new(VersionedMessage::Legacy(message), &[payer]).unwrap();
    let result = svm.send_transaction(tx);
    if let Err(ref e) = result {
        eprintln!("rejection: {:?}", e.err);
    };
    result.is_ok()
}
fn read<T: AccountDeserialize>(svm: &LiteSVM, key: Pubkey) -> T {
    T::try_deserialize(&mut svm.get_account(&key).unwrap().data.as_slice()).unwrap()
}
fn write<T: AccountSerialize>(svm: &mut LiteSVM, key: Pubkey, value: &T) {
    let mut a = svm.get_account(&key).unwrap();
    value.try_serialize(&mut a.data.as_mut_slice()).unwrap();
    svm.set_account(key, a).unwrap();
}
struct Game {
    svm: LiteSVM,
    player: Keypair,
    event: Pubkey,
    run: Pubkey,
    entry: Pubkey,
    now: i64,
}
impl Game {
    fn new() -> Self {
        let mut svm = LiteSVM::new();
        svm.add_program(
            loot_or_lose::id(),
            include_bytes!("../../../target/deploy/loot_or_lose.so"),
        )
        .unwrap();
        let mut clock = svm.get_sysvar::<Clock>();
        clock.unix_timestamp = 1000;
        svm.set_sysvar(&clock);
        let player = Keypair::new();
        svm.airdrop(&player.pubkey(), 2_000_000_000).unwrap();
        let pda = |seeds: &[&[u8]]| Pubkey::find_program_address(seeds, &loot_or_lose::id()).0;
        let event = pda(&[
            EXTRACTION_EVENT_SEED,
            player.pubkey().as_ref(),
            &0u64.to_le_bytes(),
        ]);
        let entry = pda(&[
            EXTRACTION_ENTRY_SEED,
            event.as_ref(),
            player.pubkey().as_ref(),
        ]);
        let run = pda(&[
            EXTRACTION_RUN_SEED,
            event.as_ref(),
            player.pubkey().as_ref(),
        ]);
        assert!(send(
            &mut svm,
            &player,
            instruction::CreateExtractionEvent {
                index: 0,
                seed: [42; 32],
                starts_at: 1000,
                ends_at: 86400
            },
            accounts::CreateExtractionEvent {
                event,
                organizer: player.pubkey(),
                system_program: anchor_lang::system_program::ID
            }
        ));
        assert!(send(
            &mut svm,
            &player,
            instruction::RegisterExtraction {
                player: player.pubkey()
            },
            accounts::RegisterExtraction {
                event,
                entry,
                organizer: player.pubkey(),
                system_program: anchor_lang::system_program::ID
            }
        ));
        let mut g = Self {
            svm,
            player,
            event,
            entry,
            run,
            now: 1000,
        };
        assert!(g.create());
        g
    }
    fn create(&mut self) -> bool {
        send(
            &mut self.svm,
            &self.player,
            instruction::CreateExtraction {},
            accounts::CreateExtraction {
                event: self.event,
                entry: self.entry,
                run: self.run,
                authority: self.player.pubkey(),
                system_program: anchor_lang::system_program::ID,
            },
        )
    }
    fn state(&self) -> ExtractionCompetitionRun {
        read(&self.svm, self.run)
    }
    fn at(&mut self, seconds: i64) {
        self.now = seconds;
        let mut clock = self.svm.get_sysvar::<Clock>();
        clock.unix_timestamp = seconds;
        self.svm.set_sysvar(&clock);
    }
    fn act(&mut self, action: ExtractionCommand) -> bool {
        let nonce = self.state().nonce;
        self.act_nonce(action, nonce)
    }
    fn act_nonce(&mut self, action: ExtractionCommand, nonce: u64) -> bool {
        send(
            &mut self.svm,
            &self.player,
            instruction::ExtractionAction {
                event: self.event,
                nonce,
                action,
            },
            accounts::UpdateExtraction {
                run: self.run,
                session_token: None,
                signer: self.player.pubkey(),
            },
        )
    }
    fn walk(&mut self, target: (u8, u8)) {
        let r = self.state();
        let map = if r.chamber == NO_ROOM {
            loot_or_lose::MAP
        } else {
            CHAMBER_MAPS[r.chamber as usize]
        };
        let mut queue = std::collections::VecDeque::from([((r.x, r.y), Vec::<u8>::new())]);
        let mut seen = std::collections::HashSet::new();
        let path = loop {
            let (p, path) = queue.pop_front().expect("reachable target");
            if p == target {
                break path;
            };
            if !seen.insert(p) {
                continue;
            }
            for (direction, (dx, dy)) in [(0, (0, -1)), (1, (1, 0)), (2, (0, 1)), (3, (-1, 0))] {
                let x = p.0 as i16 + dx;
                let y = p.1 as i16 + dy;
                if x > 0 && x < 15 && y > 0 && y < 9 && map[y as usize][x as usize] == b'.' {
                    let mut next = path.clone();
                    next.push(direction);
                    queue.push_back(((x as u8, y as u8), next));
                }
            }
        };
        for chunk in path.chunks(4) {
            self.at(self.now + 1);
            assert!(self.act(ExtractionCommand::Move {
                path: chunk.to_vec()
            }));
        }
    }
    fn open(&mut self, id: u8, heal: bool) {
        let pos = ROOM_POSITIONS[id as usize];
        self.walk((pos.0, pos.1 - 1));
        assert!(self.act(ExtractionCommand::Enter { room: id }));
        self.walk((12, 1));
        if id == 1 || id == 5 {
            assert!(self.act(ExtractionCommand::BeginChallenge));
            self.at(self.now + 1);
        }
        assert!(self.act(ExtractionCommand::Open { heal }));
    }
    fn leave(&mut self) {
        self.walk((2, 7));
        assert!(self.act(ExtractionCommand::Leave));
    }
    fn receipt(&self) -> Pubkey {
        Pubkey::find_program_address(
            &[EXTRACTION_RECEIPT_SEED, self.run.as_ref()],
            &loot_or_lose::id(),
        )
        .0
    }
    fn settle(&mut self) -> bool {
        let receipt = self.receipt();
        send(
            &mut self.svm,
            &self.player,
            instruction::SettleExtraction { event: self.event },
            accounts::SettleExtraction {
                run: self.run,
                receipt,
                authority: self.player.pubkey(),
                system_program: anchor_lang::system_program::ID,
            },
        )
    }
}
#[test]
fn every_room_is_valid_first_and_rewards_are_seeded_not_submitted() {
    for id in 0..6 {
        let mut g = Game::new();
        assert!(g.act(ExtractionCommand::Start));
        g.open(id, false);
        let r = g.state();
        assert_eq!(r.opened, 1 << id);
        assert_eq!(r.items[0].room, id);
        assert_eq!(
            r.items[0].value,
            extraction_rewards(&[42; 32]).unwrap()[id as usize]
        );
        assert!(!g.act(ExtractionCommand::Open { heal: false }));
        assert!(!g.create());
    }
    for seed in 0..100 {
        let r = extraction_rewards(&[seed; 32]).unwrap();
        assert_eq!(r, extraction_rewards(&[seed; 32]).unwrap());
        for (id, value) in r.iter().enumerate() {
            assert!((ROOM_RANGES[id].0..=ROOM_RANGES[id].1).contains(value));
        }
    }
}
#[test]
fn path_nonce_speed_and_proximity_are_enforced_atomically() {
    let mut g = Game::new();
    assert!(!g.settle());
    assert!(g.act(ExtractionCommand::Start));
    let initial = g.state().nonce;
    assert!(!g.act_nonce(ExtractionCommand::Move { path: vec![1] }, initial - 1));
    assert!(!g.act(ExtractionCommand::Move {
        path: vec![1, 3, 1, 3, 1]
    }));
    assert!(!g.act(ExtractionCommand::Move {
        path: vec![1, 1, 3, 0]
    }));
    assert_eq!((g.state().x, g.state().y), (1, 1));
    assert_eq!(g.state().nonce, initial);
    assert!(!g.act(ExtractionCommand::Enter { room: 5 }));
    assert!(!g.act(ExtractionCommand::Move { path: vec![4] }));
    assert!(g.act(ExtractionCommand::Move {
        path: vec![1, 1, 1, 1]
    }));
    assert!(!g.act(ExtractionCommand::Move { path: vec![1] }));
    let other = Keypair::new();
    g.svm.airdrop(&other.pubkey(), 10000000).unwrap();
    assert!(!send(
        &mut g.svm,
        &other,
        instruction::ExtractionAction {
            event: g.event,
            nonce: initial + 1,
            action: ExtractionCommand::Observe
        },
        accounts::UpdateExtraction {
            run: g.run,
            session_token: None,
            signer: other.pubkey()
        }
    ));
}
#[test]
fn inventory_curse_healing_room_limit_and_extraction_receipt() {
    let mut g = Game::new();
    assert!(g.act(ExtractionCommand::Start));
    g.open(3, false);
    g.leave();
    g.open(0, false);
    assert_eq!(g.state().hp, 85);
    g.leave();
    g.open(2, false);
    assert_eq!(g.state().opened.count_ones(), 3);
    assert_ne!(g.state().offer.room, NO_ROOM);
    assert!(!g.act(ExtractionCommand::ChooseItem { slot: 2 }));
    assert!(!g.act(ExtractionCommand::Leave));
    assert!(g.act(ExtractionCommand::ChooseItem { slot: 1 }));
    g.leave();
    assert!(!g.act(ExtractionCommand::Enter { room: 4 }));
    g.walk((14, 8));
    assert!(g.act(ExtractionCommand::BeginExtract));
    assert!(!g.act(ExtractionCommand::FinishExtract));
    g.at(g.now + 1);
    assert!(!g.act(ExtractionCommand::FinishExtract));
    g.at(g.now + 1);
    assert!(g.act(ExtractionCommand::FinishExtract));
    let r = g.state();
    assert_eq!(r.phase, ExtractionPhase::Extracted);
    assert_eq!(r.banked, r.total().unwrap());
    assert!(g.settle());
    let receipt: ExtractionReceipt = read(&g.svm, g.receipt());
    assert_eq!(receipt.banked, r.banked);
    assert_eq!(receipt.elapsed_ms % 1000, 0);
    assert!(!g.settle());
    assert!(!g.act(ExtractionCommand::FinishExtract));
    assert!(!g.create());
}
#[test]
fn challenges_use_chain_time_healing_caps_and_extraction_interrupts() {
    let mut g = Game::new();
    assert!(g.act(ExtractionCommand::Start));
    g.walk((3, 6));
    assert!(g.act(ExtractionCommand::Enter { room: 1 }));
    g.walk((12, 1));
    assert!(!g.act(ExtractionCommand::Open { heal: false }));
    assert!(g.act(ExtractionCommand::BeginChallenge));
    assert!(!g.act(ExtractionCommand::BeginChallenge));
    g.at(g.now + 2);
    assert!(g.act(ExtractionCommand::Open { heal: false }));
    assert_eq!(g.state().hp, 80);
    assert_eq!(g.state().items[0].room, NO_ROOM);
    g.leave();
    g.open(2, true);
    assert_eq!(g.state().hp, 100);
    assert_eq!(g.state().items[0].room, NO_ROOM);
    g.leave();
    g.walk((14, 8));
    assert!(g.act(ExtractionCommand::BeginExtract));
    assert!(g.act(ExtractionCommand::CancelExtract));
    g.at(g.now + 3);
    assert!(!g.act(ExtractionCommand::FinishExtract));
    assert!(g.act(ExtractionCommand::BeginExtract));
    g.at(g.now + 1);
    assert!(g.act(ExtractionCommand::Move { path: vec![3] }));
    g.at(g.now + 2);
    assert!(!g.act(ExtractionCommand::FinishExtract));
}
#[test]
fn disconnect_deadline_and_hazards_cannot_be_paused_by_a_client() {
    let mut g = Game::new();
    assert!(g.act(ExtractionCommand::Start));
    let mut r = g.state();
    r.x = 7;
    r.y = 4;
    r.immune_until_ms = 0;
    write(&mut g.svm, g.run, &r);
    g.at(1010);
    assert!(g.act(ExtractionCommand::Observe));
    assert!(g.state().hp < 100);
    assert!(g.state().hazard_ms > 0);
    g.at(1180);
    assert!(g.act(ExtractionCommand::Observe));
    assert!(matches!(
        g.state().phase,
        ExtractionPhase::Dead | ExtractionPhase::TimedOut
    ));
    assert_eq!(g.state().banked, 0);
    assert!(g.settle());
    let mut g = Game::new();
    assert!(g.act(ExtractionCommand::Start));
    g.at(1180);
    assert!(g.act(ExtractionCommand::FinishExtract));
    assert_eq!(g.state().phase, ExtractionPhase::TimedOut);
    assert_eq!(g.state().ended_at, 1180);
    assert!(g.settle());
}
#[test]
fn sessions_are_wallet_bound_expiring_and_revocable_without_changing_score() {
    let mut g = Game::new();
    let signer = Keypair::new();
    g.svm.airdrop(&signer.pubkey(), 10000000).unwrap();
    let token = Pubkey::find_program_address(
        &[
            b"session_token_v2",
            loot_or_lose::id().as_ref(),
            signer.pubkey().as_ref(),
            g.player.pubkey().as_ref(),
        ],
        &session_keys::id(),
    )
    .0;
    let value = session_keys::SessionTokenV2 {
        authority: g.player.pubkey(),
        target_program: loot_or_lose::id(),
        session_signer: signer.pubkey(),
        fee_payer: g.player.pubkey(),
        valid_until: 1240,
    };
    let mut a = g.svm.get_account(&g.run).unwrap();
    a.owner = session_keys::id();
    a.data = vec![0; 8 + 32 * 4 + 8];
    value.try_serialize(&mut a.data.as_mut_slice()).unwrap();
    g.svm.set_account(token, a).unwrap();
    let wallet = accounts::WalletExtraction {
        run: g.run,
        authority: g.player.pubkey(),
    };
    assert!(send(
        &mut g.svm,
        &g.player,
        instruction::AuthorizeExtraction {
            event: g.event,
            signer: signer.pubkey(),
            expires: 1240
        },
        wallet
    ));
    let act = |g: &mut Game, signer: &Keypair| {
        let nonce = g.state().nonce;
        send(
            &mut g.svm,
            signer,
            instruction::ExtractionAction {
                event: g.event,
                nonce,
                action: ExtractionCommand::Observe,
            },
            accounts::UpdateExtraction {
                run: g.run,
                session_token: Some(token),
                signer: signer.pubkey(),
            },
        )
    };
    assert!(g.act(ExtractionCommand::Start));
    assert!(act(&mut g, &signer));
    assert!(send(
        &mut g.svm,
        &g.player,
        instruction::RevokeExtraction { event: g.event },
        accounts::WalletExtraction {
            run: g.run,
            authority: g.player.pubkey()
        }
    ));
    assert!(!act(&mut g, &signer));
    assert!(g.act(ExtractionCommand::Observe));
    assert!(send(
        &mut g.svm,
        &g.player,
        instruction::AuthorizeExtraction {
            event: g.event,
            signer: signer.pubkey(),
            expires: 1001
        },
        accounts::WalletExtraction {
            run: g.run,
            authority: g.player.pubkey()
        }
    ));
    g.at(1001);
    assert!(!act(&mut g, &signer));
}

#[test]
fn all_twenty_three_room_combinations_finish_without_duplicate_entries() {
    for a in 0..4 {
        for b in a + 1..5 {
            for c in b + 1..6 {
                let mut g = Game::new();
                assert!(g.act(ExtractionCommand::Start));
                for room in [a, b, c] {
                    g.open(room, false);
                    if g.state().offer.room != NO_ROOM {
                        assert!(g.act(ExtractionCommand::ChooseItem { slot: 0 }));
                    }
                    g.leave();
                }
                assert_eq!(g.state().opened.count_ones(), 3);
                g.walk((14, 8));
                assert!(g.act(ExtractionCommand::BeginExtract));
                g.at(g.now + 2);
                assert!(g.act(ExtractionCommand::FinishExtract));
                assert!(g.settle());
                assert!(!g.create());
            }
        }
    }
}
#[test]
fn event_registration_is_organizer_only_and_spoofed_scores_cannot_settle() {
    let mut g = Game::new();
    let other = Keypair::new();
    g.svm.airdrop(&other.pubkey(), 10000000).unwrap();
    let entry = Pubkey::find_program_address(
        &[
            EXTRACTION_ENTRY_SEED,
            g.event.as_ref(),
            other.pubkey().as_ref(),
        ],
        &loot_or_lose::id(),
    )
    .0;
    assert!(!send(
        &mut g.svm,
        &other,
        instruction::RegisterExtraction {
            player: other.pubkey()
        },
        accounts::RegisterExtraction {
            event: g.event,
            entry,
            organizer: other.pubkey(),
            system_program: anchor_lang::system_program::ID
        }
    ));
    assert!(g.act(ExtractionCommand::Start));
    g.walk((14, 8));
    assert!(g.act(ExtractionCommand::BeginExtract));
    g.at(g.now + 2);
    assert!(g.act(ExtractionCommand::FinishExtract));
    let mut r = g.state();
    r.banked = 500;
    write(&mut g.svm, g.run, &r);
    assert!(!g.settle());
    r.banked = 0;
    r.rewards[0] += 1;
    write(&mut g.svm, g.run, &r);
    assert!(!g.settle());
}
