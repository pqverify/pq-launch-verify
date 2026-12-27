[简体中文](README.zh.md)　·　[Back to PQ Inscription](../README.md)

# PQ Inscription · Groth16 fork study

[See the newer direct zk-STARK experiment and its separate proof samples](../stark/README.md).

**What stops someone with a stolen wallet key from withdrawing a wrapped position?** The prototype requires two post-quantum signatures independent of the original wallet. Both bind the redemption address. The EOA key alone cannot satisfy this check. The two signing keys share one recovery secret, so keep that backup separate from the wallet.

The fork test demonstrated redemption to new addresses without the original wallet, reconciled both holders’ payouts and recorded rejection of invalid signatures and duplicate spends. We did not simulate a fully compromised device. The protection assumes the recovery secret remains safe.

The [wrapping measurements](fork.json) come from a single Quantum Inu run. The [token inventory](coverage.json) uses a separate block to describe the proposed scope.

## Quantum Inu deposits and redemptions

[Token](https://bscscan.com/token/0x19Fe6ad4389eC7053fCE35D12Cd2573148b07777) · [Flap dividend contract](https://bscscan.com/address/0x4C206dECA36afd9456E9a76B54882A31De6ef3C1) · [BSC fork block 141836319](https://bscscan.com/block/141836319)

On a local Anvil fork, we wrapped 1,000,000 tokens, transferred 300,000 inside the pool and funded the existing dividend contract twice with 1 WBNB each. The pool received 0.002379198440893293 BNB. Alice redeemed 700,000 tokens and 0.001665438908 BNB. Bob redeemed 300,000 tokens and 0.000713759532 BNB. No principal remained. Integer rounding left 893,293 wei in the pool. These simulated distributions do not predict future returns.

| Operation | Gas | ZK proof in a fresh process |
| --- | ---: | ---: |
| Initial approval | 48,948 | None |
| Wrap | 6,259,416 | 508 ms |
| Transfer with change | 6,498,116 | 710 ms |
| First dividend credit | 5,895,956 | 564 ms |
| Second dividend credit | 5,791,042 | 538 ms |
| Alice redeems | 5,116,083 | 545 ms |
| Bob redeems | 4,990,320 | 554 ms |

Desktop environment, Node.js 22. Proof timings include witness calculation. Generating both signatures took roughly 1.9 additional seconds per inscription operation. Timings exclude historical scans, network delays and block inclusion. The history contained only five inscription records. Each row is a single observation.

## Where does ZK enter the process?

| Action | Authorization | Proof and state checks |
| --- | --- | --- |
| Mainnet token issuance | Two platform PQ signatures | Verify the Launcher record and original signatures. The inscription circuit plays no part in issuance. |
| ERC-20 approval | Regular wallet | Standard approval before wrapping. |
| Wrap | The depositor submits the transaction and the client signs with two ephemeral PQ keys. | The circuit links the amount to a new commitment. The pool checks actual tokens received. The deposit keys are separate from the new inscription’s spending keys. |
| Transfer | Two PQ signatures for the input inscription | The circuit checks ownership, membership and conservation. The pool rejects reused spend markers. |
| Dividend credit | Two holder PQ signatures | The circuit computes credit using principal and the cumulative distribution index. The pool checks that index. |
| Redemption | Two holder PQ signatures bind the destination. | The proof establishes the amount due. The pool pays out tokens and rewards. The amounts and destination are public. |

The client generates proofs locally. The pool checks both PQ signatures, then calls the Groth16 verifier before checking the dividend index and updating state. Native signature replay covers only the PQ step. It cannot establish actual payment or replace proof verification and review of the circuit, setup and contract.

## Independent replay

Run the first command in the repository root to check [Quantum Inu issuance](issuance.json). The remaining commands run in this lab directory. The replay script defaults to offline verification. Network options make read-only calls. The script needs no wallet keys.

```sh
node verify.mjs 0x19Fe6ad4389eC7053fCE35D12Cd2573148b07777 --json
cd labs/pq-inscription/evidence
npm ci --ignore-scripts
node replay.mjs
node replay.mjs --chapel
node replay.mjs --mainnet
node inspect.mjs
```

The [offline samples](vectors.json) came from a separate run at the same fork block. The script reconstructs six digests, verifies both signatures per action and all six proofs, rebuilds input roots and checks for repeated spend markers within the samples. Each digest binds the chain, pool, public inputs, destination and encrypted payload hashes. These selected fields cannot establish public transaction inclusion, delivery of the encrypted data or the absence of other withdrawal paths.

- At [Chapel block 150966436](chapel.json), both native calls returned a full 32-byte integer 1 for each original signature. Changing one bit of each digest returned 0 throughout.
- At [BSC mainnet block 141840419](mainnet.json), both calls returned empty data, which cannot count as a pass. Live replay selects a current block and may yield different results. [BNB Chain interface rules](https://docs.bnbchain.org/post-quantum/phase-0/integration/)
- The Groth16 setup is experimental. The proofs verify against the supplied key. Independent review, production setup and a switch to native execution remain untested. A distribution can make an in-flight proof stale and require fresh synchronization and signatures. Recovery depends on reliable chain history and correct recipient details.

The temporary deposit signatures establish that the client signed the action. They do not establish that the depositor controls the new inscription’s spending keys. Signing a ciphertext hash cannot guarantee that the recipient can recover the note. Before accepting deposits, we still need to check recipient keys, demonstrate backup recovery and complete an independent audit.

## Public data boundaries

The public token and protocol addresses, issuance block and digest can be linked to the issuing wallet. The sample pool and destinations exist for local testing only. Never send funds to them. Test identities are disposable. The replay material contains public test keys, signatures, proofs, public inputs, ciphertext hashes and a verification key. It omits private keys, recovery secrets, raw encrypted messages, private RPC settings, full transactions and local logs. Online RPC providers can observe request origins and queries.

## Reading the data

- `fork.json` contains the test settings, gas, timings, checks and payment amounts in wei. We used fresh local processes and ephemeral keys. The experimental contract, client and circuit sources are scheduled for publication. These are project-reported results.
- `coverage.json` includes the chain ID, block hash, Launcher and counts by quote. The [inventory script](inspect.mjs) enumerates `tokens(i)` at that block and reads issuance records, dividend contracts, thresholds and decimals. It neither replays every launch signature nor exercises deposits and redemptions across all 84 tokens.
- Use Node.js 22 for the commands above. Optionally set `BSC_RPC_URL` and `CHAPEL_RPC_URL` locally. The inventory requires historical BSC state. Keep private RPC credentials out of the repository.
