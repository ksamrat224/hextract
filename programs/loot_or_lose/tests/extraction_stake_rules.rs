use loot_or_lose::extraction_stake::{
    extraction_reserve, extraction_return, MAX_BANKED_GOLD, MAX_STAKE_CENTS, MIN_STAKE_CENTS,
};

#[test]
fn gold_boundaries_and_failures() {
    let stake = 500;
    for (gold, expected) in [
        (0, 0), (1, 125), (49, 125), (50, 250), (119, 250),
        (120, 375), (199, 375), (200, 500), (299, 500),
        (300, 625), (349, 625), (350, 750), (390, 750),
    ] {
        assert_eq!(extraction_return(stake, gold, true).unwrap(), expected);
        assert_eq!(extraction_return(stake, gold, false).unwrap(), 0);
    }
    assert!(extraction_return(stake, MAX_BANKED_GOLD + 1, true).is_err());
    assert!(extraction_return(MIN_STAKE_CENTS - 1, 100, true).is_err());
    assert!(extraction_return(MAX_STAKE_CENTS + 1, 100, true).is_err());
}

#[test]
fn every_stake_reserves_the_maximum_and_floors_cents() {
    for stake in MIN_STAKE_CENTS..=MAX_STAKE_CENTS {
        let reserve = extraction_reserve(stake).unwrap();
        assert_eq!(reserve, stake * 3 / 2);
        for gold in 0..=MAX_BANKED_GOLD {
            assert!(extraction_return(stake, gold, true).unwrap() <= reserve);
        }
    }
    assert_eq!(extraction_return(101, 300, true).unwrap(), 126);
    assert_eq!(extraction_return(101, 350, true).unwrap(), 151);
}
