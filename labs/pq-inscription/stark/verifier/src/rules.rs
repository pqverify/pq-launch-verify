// SPDX-License-Identifier: AGPL-3.0-or-later
// Fork lab ONLY. Custom note ledger on top of the NONOS format-8 engine.
// Whole-token benchmark. 24-bit principal, 38-bit on-chain cumulative
// dividend index (wei per whole token), 61-bit credit. One in, two out.
use air8::shield::{
    expr::{Rules, E},
    layout::*,
    program::*,
};
use stark8::poseidon2::zeros;
const H: usize = 20;
const POS: usize = 2;
const NF: usize = POS + H;
const PAIR: usize = NF + 1;
const APP: usize = PAIR + 1;
const LIMIT: u64 = (1 << 24) - 1;
const TAG: u64 = 0x50514e30;
const NOTE: u64 = 0x50514e31;
const MARK: u64 = 0x50514e32;
pub fn rules(w: &[u64]) -> Rules {
    let mut r = Rules::default();
    let x = |i| k(w[i]);
    let v = |i| E::Cur(42 + i);
    let old = E::Cur(34);
    let delta = x(5).minus(old.clone());
    // Inputs 7..10 are contract-checked one-hot flags. The on-chain
    // contract bounds the two public principals, payout, and index.
    let mint = x(7);
    let split = x(8);
    let exit = x(10);
    for (s, y) in [
        v(0),
        v(1),
        v(2),
        v(3),
        v(4),
        delta.clone(),
        k(LIMIT).minus(v(0)),
        k(LIMIT).minus(v(2)),
        k(LIMIT).minus(v(3)),
        old.clone(),
    ]
    .into_iter()
    .enumerate()
    {
        r.at(64 * s + 63, E::Cur(RACC).minus(y));
    }
    r.at(0, mint.clone().times(v(0)));
    r.at(0, mint.clone().times(v(1)));
    r.at(0, mint.clone().times(old.clone()));
    r.at(0, v(0).plus(x(46)).minus(v(2)).minus(v(3)).minus(x(47)));
    r.at(0, k(1).minus(split.clone()).times(v(3)));
    r.at(0, exit.clone().times(v(2)));
    r.at(0, v(1).plus(v(0).times(delta)).minus(v(4)).minus(x(6)));
    r.at(0, exit.clone().times(v(4)));
    r.at(0, v(2).times(E::Cur(35)).minus(k(1).minus(exit.clone())));
    r.at(0, v(3).times(E::Cur(36)).minus(split.clone()));
    r.at(0, v(4).minus(v(1)).times(E::Cur(37)).minus(x(9)));
    let win = |lane, c| Win { lane, c };
    input(
        &mut r,
        &win(0, 0),
        [
            x(1),
            x(2),
            x(3),
            x(4),
            E::Cur(16),
            E::Cur(17),
            E::Cur(18),
            k(TAG),
        ],
    );
    output_is(&mut r, 0, 0, reg4(30), None);
    input(
        &mut r,
        &win(0, 1),
        [
            E::Cur(30),
            E::Cur(31),
            E::Cur(32),
            E::Cur(33),
            v(0),
            v(1),
            old,
            k(NOTE),
        ],
    );
    let prev = |lane, c| core::array::from_fn(|i| win(lane, c).out(lane, i));
    for j in 0..H {
        let a = win(0, POS + j);
        level(&mut r, &a, prev(0, POS + j), 0);
        accumulate(&mut r, &a, 0, j == 0);
    }
    output_is(&mut r, 0, NF - 1, digest(w, 11), Some(k(1).minus(mint)));
    input(
        &mut r,
        &win(0, NF),
        [
            E::Cur(30),
            E::Cur(31),
            E::Cur(32),
            E::Cur(33),
            E::Cur(ACC[0]),
            k(0),
            k(0),
            k(MARK),
        ],
    );
    output_is(&mut r, 0, NF, digest(w, 24), None);
    for j in 0..2 {
        let a = win(1, j);
        input(
            &mut r,
            &a,
            [
                a.w(1, 0),
                a.w(1, 1),
                a.w(1, 2),
                a.w(1, 3),
                v(2 + j),
                if j == 0 { v(4) } else { k(0) },
                x(5),
                k(NOTE),
            ],
        );
        let alive = if j == 0 {
            k(1).minus(exit.clone())
        } else {
            split.clone()
        };
        for i in 0..4 {
            r.at(
                output_row(j),
                alive.clone().times(E::Cur(8 + i)).minus(x(32 + 4 * j + i)),
            );
        }
    }
    input(&mut r, &win(1, PAIR), core::array::from_fn(|i| x(32 + i)));
    for j in 0..H - 1 {
        let c = APP + j;
        let a = win(0, c);
        let empty = if j == 0 {
            zeros(1)[1].map(E::c)
        } else {
            prev(0, c)
        };
        level(&mut r, &a, empty, 0);
        level(&mut r, &win(1, c), prev(1, c), 0);
        accumulate(&mut r, &a, 0, j == 0);
    }
    output_is(&mut r, 0, APP + H - 2, digest(w, 11), None);
    output_is(&mut r, 1, APP + H - 2, digest(w, 19), None);
    r.at(output_row(APP + H - 2), E::Cur(ACC[0]).minus(x(23)));
    r
}
