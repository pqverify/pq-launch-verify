// SPDX-License-Identifier: AGPL-3.0-or-later
//! Offline replay for the six PQ Inscription samples. No secret witness or RPC.
//! The companion Node script checks the holder signatures and payment details.
mod rules;
use air8::shield::{air::TransferAir, expr::Program, hash::Digest, stand_in, tree::sparse};
use stark8::{
    air::{Air, Boundary},
    field::Field,
    hash::Keccak35,
    stark::{verify_with, T2},
    wire::decode_compact,
    Fp,
};
use std::{
    collections::BTreeSet,
    io::{self, BufRead},
};

const HEIGHT: usize = 20;
const WORDS: usize = 80;
const OPS: [u64; 6] = [0, 1, 2, 2, 3, 3];

// Use NON-OS' format-8 transition checks, domain and public word encoding.
// The row constraints are the PQ Inscription rules used on the local fork.
struct Inscription {
    base: TransferAir,
    program: Program,
    sets: Vec<Vec<usize>>,
    which: Vec<usize>,
}
impl Inscription {
    fn new(words: &[u64; WORDS]) -> Option<Self> {
        let base = TransferAir::new(words)?;
        // Deduplicate expressions before substituting values. Two public words
        // that happen to be equal must still yield distinct references.
        let vars: Vec<_> = (0..WORDS).map(stand_in).collect();
        let template = rules::rules(&vars);
        let (sets, which) = template.sets();
        let bind = |k| vars.iter().position(|&v| v == k).map_or(k, |i| words[i]);
        let exprs: Vec<_> = template
            .rules
            .iter()
            .map(|(expr, _)| expr.map_consts(&bind))
            .collect();
        Some(Self {
            base,
            program: Program::new(&exprs),
            sets,
            which,
        })
    }
}

impl Air for Inscription {
    fn width(&self) -> usize {
        self.base.width()
    }
    fn log_rows(&self) -> u32 {
        self.base.log_rows()
    }
    fn max_degree(&self) -> usize {
        self.base.max_degree()
    }
    fn constraints(&self) -> usize {
        self.base.constraints()
    }
    fn eval<F: Field>(&self, cur: &[F], next: &[F], per: &[F], out: &mut [F]) {
        self.base.eval(cur, next, per, out)
    }
    fn periodic(&self) -> Vec<Vec<Fp>> {
        self.base.periodic()
    }
    fn row_sets(&self) -> Vec<Vec<usize>> {
        self.sets.clone()
    }
    fn row_constraints(&self) -> Vec<usize> {
        self.which.clone()
    }
    fn eval_rows<F: Field>(&self, cur: &[F], next: &[F], _: &[F], out: &mut [F]) {
        self.program.eval(cur, next, out);
    }
    fn boundaries(&self) -> Vec<Boundary> {
        self.base.boundaries()
    }
    fn statement(&self) -> Vec<u8> {
        self.base.statement()
    }
}

fn decode(line: &str) -> Result<([u64; WORDS], Vec<u8>), &'static str> {
    let mut fields = line.split_ascii_whitespace();
    let mut words = [0; WORDS];
    for w in &mut words {
        *w = fields
            .next()
            .ok_or("missing public word")?
            .parse()
            .map_err(|_| "invalid public word")?;
    }
    let hex = fields.next().ok_or("missing proof")?;
    if fields.next().is_some() || hex.len() % 2 != 0 || hex.len() > 262144 || !hex.is_ascii() {
        return Err("invalid proof line");
    }
    let proof = (0..hex.len())
        .step_by(2)
        .map(|j| u8::from_str_radix(&hex[j..j + 2], 16))
        .collect::<Result<Vec<_>, _>>()
        .map_err(|_| "invalid proof hex")?;
    Ok((words, proof))
}

fn verify(air: &Inscription, encoded: &[u8]) -> bool {
    decode_compact::<Keccak35, _>(encoded, air, &T2)
        .is_some_and(|proof| verify_with::<Keccak35, _>(air, &proof, &T2).is_ok())
}

fn main() -> Result<(), &'static str> {
    let mut lines = io::stdin().lock().lines();
    let mut leaves: Vec<(u64, Digest)> = Vec::new();
    let mut spent = BTreeSet::new();
    let mut root = stark8::poseidon2::zeros(HEIGHT)[HEIGHT];
    for (i, op) in OPS.into_iter().enumerate() {
        let line = lines
            .next()
            .ok_or("missing sample")?
            .map_err(|_| "read failed")?;
        let (w, proof) = decode(&line)?;
        let air = Inscription::new(&w).ok_or("invalid public inputs")?;
        if !verify(&air, &proof) {
            return Err("STARK verification failed");
        }
        let mut changed = w;
        changed[0] ^= 1;
        let control = Inscription::new(&changed).ok_or("invalid control statement")?;
        if verify(&control, &proof) {
            return Err("changed public operation accepted");
        }

        if w[0] != op || w[23] != i as u64 || (0..4).any(|j| w[7 + j] != u64::from(j as u64 == op))
        {
            return Err("unexpected operation or sequence");
        }
        let digest = |start: usize| -> Digest { std::array::from_fn(|j| Fp::new(w[start + j])) };
        if root != digest(11) {
            return Err("wrong start root");
        }
        if w[24..28] == [0; 4] || (op != 0 && !spent.insert(w[24..28].to_vec())) {
            return Err("empty or reused spend marker");
        }
        // Two leaves are appended per operation, including unused slots.
        for (j, pos) in [32, 36].into_iter().enumerate() {
            let cm = digest(pos);
            let occupied = if j == 0 { op != 3 } else { op == 1 };
            if (cm != [Fp::ZERO; 4]) != occupied {
                return Err("unexpected output shape");
            }
            leaves.push((leaves.len() as u64, cm));
        }
        root = sparse(&leaves, HEIGHT, 0).1;
        if root != digest(19) {
            return Err("wrong end root");
        }
        println!("Sample {} verified ({} bytes)", i + 1, proof.len());
    }
    if lines.next().is_some() {
        return Err("unexpected extra sample");
    }
    println!("6 STARK proofs verified, 6 changes rejected, 6 root updates reconstructed");
    Ok(())
}
