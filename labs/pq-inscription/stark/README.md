[简体中文](README.zh.md)　·　[Back to the PQ Inscription proposal](../README.md)

# PQ Inscription · Dual signatures and direct zk-STARK verification

**Can the wallet paying gas redirect a redemption to itself?**

We replaced Alice’s redemption address with Bob’s and kept both of Alice’s signatures. The pool rejected the call. With the signed address restored, Alice received 700,000 Quantum Inu and her share of the dividends. Both signatures cover the recipient, so another wallet can relay the transaction.

The second experiment asks what happens when a transfer falls between two dividend payments. [Five rounds with three holders](#settlement) show who earned each distribution and where the rounding remainder went.

| Evidence | What it covers |
| --- | --- |
| [BSC mainnet issuance](../evidence/issuance.json) | The platform signed the launch terms for Quantum Inu. The wrapping experiments ran locally. |
| [Fork samples](vectors.json) | One wrap, one transfer, two dividend credits and two redemptions, with 12 signatures and six STARK proofs |
| [Measurements](measurements.json) | Gas, proof timings, two payout paths and five rounds of settlement |

## Replay the samples

Use Node.js 22 and stable Rust. We tested with Rust 1.93.1. Start at the repository root. The initial dependency download needs a connection. The replay then runs offline without a website, RPC, wallet or gas.

```sh
npm ci --ignore-scripts --no-audit --no-fund
cd labs/pq-inscription/stark
cargo fetch --locked --manifest-path verifier/Cargo.toml
node replay.mjs --all
```

Look for these lines in the output.

```text
PASS  12 signatures, 12 modified digests rejected, both payout addresses bound
PASS  6 linked operations, 3 settlement comparisons, 5-round remainder 4478126 wei
6 STARK proofs verified, 6 changes rejected, 6 root updates reconstructed
```

The [Node script](replay.mjs) reconstructs the signing domain from the chain ID, pool, token and verifier. For each operation it rebuilds the digest from 80 public inputs, the destination and two ciphertext hashes. It checks ML-DSA-65 and SLH-DSA-SHA2-128s and swaps the two redemption destinations as a control. Running `node replay.mjs` alone checks signatures and accounting only.

With `--all`, the [Rust verifier](verifier/src/main.rs) checks all six proofs against the [inscription rules](verifier/src/rules.rs) and rebuilds the commitment tree after each operation. Flipping one bit of each public operation code made all six original proofs fail. The replay uses the T2 parameter set from a pinned [NON-OS STARKs revision](https://github.com/NON-OS/STARKs/tree/34fa23bed3fa6562c8e8d7a3333e8928c59f9390). The experimental EVM verifier also checked STARK proofs directly without a Groth16 wrapper.

We generated these public samples in a separate run with temporary identities. Private keys, raw ciphertexts and full transactions are omitted. The offline replay checks the supplied samples and accounting. Gas, asset delivery and contract reverts are observations from the local fork. The command does not rerun the entire pool.

<a id="settlement"></a>

## Who earned the first dividend?

Alice deposited a million tokens and transferred 300,000 to Bob after the first distribution. Carol deposited 500,000 after the second. Alice, Bob and Carol redeemed after rounds three, four and five respectively. Each test identity had a separate recovery secret and destination. The two deposits shared a simulated funding wallet.

| Round | Alice | Bob | Carol | Pool receipt in wei |
| ---: | ---: | ---: | ---: | ---: |
| 1 | 1,000,000 | 0 | 0 | 23,791,984,408,932,943 |
| 2 | 700,000 | 300,000 | 0 | 23,791,984,408,932,943 |
| 3 | 700,000 | 300,000 | 500,000 | 35,687,976,613,399,415 |
| 4 | 0 | 300,000 | 500,000 | 19,033,587,527,146,354 |
| 5 | 0 | 0 | 500,000 | 11,895,992,204,466,471 |

For each round, divide the receipt by the number of tokens in the pool, round down to whole wei per token and multiply by each balance. Alice earned the entire first distribution. Carol participated from round three. The pool received **0.114201525162878126 BNB**, paid **0.1142015251584 BNB** and retained **4,478,126 wei** in rounding remainders. All three payouts and the remainder matched across both implementations down to the wei.

Two additional scenarios started from the same post-transfer snapshot. The pool claimed BNB directly in one and received WBNB from an external batch distribution in the other. It reconciled dividends and unwrapped WBNB before changing balances. Repeating the batch added no second credit. A credit updates the inscription. Principal and dividends leave together at redemption.

## The same operations with two proof systems

[Quantum Inu](https://bscscan.com/token/0x19Fe6ad4389eC7053fCE35D12Cd2573148b07777) · [Flap dividend contract](https://bscscan.com/address/0x4C206dECA36afd9456E9a76B54882A31De6ef3C1) · [BSC block 141836319](https://bscscan.com/block/141836319) · Local Anvil fork under Osaka rules

For the two-holder batch scenario, the test deposited 20 WBNB into the dividend contract twice. The pool received its proportional share. The comparison uses a Groth16 build that also accounts for WBNB. Both versions verified both signatures in EVM bytecode. Gas figures cover each full operation.

| Operation | Groth16 gas | STARK gas | Median Groth16 proof | Median STARK proof |
| --- | ---: | ---: | ---: | ---: |
| Wrap | 6,261,666 | 8,049,013 | 520 ms | 1,447 ms |
| Transfer with change | 6,480,709 | 7,941,552 | 539 ms | 1,329 ms |
| Credit 1 / 2 | 5,865,238 / 5,746,184 | 8,069,128 / 7,956,221 | 533 ms | 1,305 ms |
| Redeem A / B | 5,087,362 / 5,039,336 | 8,188,240 / 8,122,939 | 535 ms | 1,107 ms |

Initial approval cost another 48,948 gas. Deployment and external batch calls are separate. The two versions also differ in amount encoding and tree updates. Timings are medians of five independent synthetic runs per operation including witness generation, excluding signing, network time and process startup. STARK timings also include local constraint checks and encoding. The benchmark and published replay samples came from separate runs, so their gas figures differ.

## Scope

This unaudited research prototype runs locally. Deposits are closed. Each spend requires two signatures derived from one independent recovery secret. Deposit and redemption addresses and amounts are public. Regular wallets and the network retain their [existing signing rules](https://docs.bnbchain.org/post-quantum/phase-0/overview/).

The client signed the initial deposit with temporary keys. The published signatures alone cannot establish that the recipient backed up the keys for the resulting inscription.

The study used whole Quantum Inu tokens only. A note holds at most 16,777,215 tokens. The cumulative dividend index uses 38 bits and credit uses 61 bits. Each operation, including redemption, takes two slots in a 20-level tree. Reaching a capacity or numeric limit can block exits. Changes in balances or dividends can require a fresh proof before submission.

[Earlier Groth16 report](../evidence/README.md)　·　[Rust verifier license AGPL-3.0-or-later](verifier/LICENSE)
