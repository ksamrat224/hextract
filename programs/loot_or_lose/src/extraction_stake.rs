//! Proposed rules for a future staked Extraction run. This module does not
//! authorize a transaction or make the V1 competition stakeable.
use anchor_lang::prelude::*;
use crate::GameError;

pub const STAKED_EXTRACTION_RULES: u8 = 2;
pub const MIN_STAKE_CENTS: u64 = 100;
pub const MAX_STAKE_CENTS: u64 = 10_000;
// The two highest room maxima are 250 and 140 demo gold.
pub const MAX_BANKED_GOLD: u16 = 390;

/// Returns the total credits returned, including the original stake contribution.
/// Each V2 calculation floors once to whole cents. Death or wallet forfeit returns zero.
pub fn extraction_return(stake_cents: u64, banked_gold: u16, extracted: bool) -> Result<u64> {
    require!(
        (MIN_STAKE_CENTS..=MAX_STAKE_CENTS).contains(&stake_cents),
        GameError::Stake
    );
    require!(banked_gold <= MAX_BANKED_GOLD, GameError::ExtractionScore);
    let (numerator, denominator): (u64, u64) = if !extracted || banked_gold == 0 {
        (0, 1)
    } else {
        match banked_gold {
            1..=49 => (1, 4),
            50..=119 => (1, 2),
            120..=199 => (3, 4),
            200..=299 => (1, 1),
            300..=349 => (5, 4),
            _ => (3, 2),
        }
    };
    stake_cents
        .checked_mul(numerator)
        .map(|value| value / denominator)
        .ok_or_else(|| error!(GameError::Overflow))
}

pub fn extraction_reserve(stake_cents: u64) -> Result<u64> {
    extraction_return(stake_cents, MAX_BANKED_GOLD, true)
}

