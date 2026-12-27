**English**　·　[简体中文](README.zh.md)

# PQ Inscription
### A proposal for holder authorization with dual post-quantum signatures and zk-STARKs

**The platform signs the launch. Holders sign each spend.**

[Quantum Inu launched on BSC](evidence/issuance.json) with two post-quantum signatures from PQ Launch. Those signatures record what the platform authorized at issuance. Who gets to move the tokens after that?

PQ Inscription lets a holder choose how much to wrap. The pool holds the original tokens. An **inscription** is an encrypted record of the holder’s claim on those tokens and their share of dividends. The holder can leave the rest in a regular wallet for everyday trading.

In the prototype, moving a wrapped position requires the holder’s ML-DSA-65 and SLH-DSA-SHA2-128s signatures. A zk-STARK proof lets the pool check how the balance and dividends change. A different wallet can pay gas. **The original wallet key alone cannot authorize a withdrawal.**

> **Proposal · BSC fork tested**
>
> Within 24 hours of publishing this update, we plan to repeat the wrap, transfer, dividend and redemption tests and publish a frontend preview. Deposits remain closed.

[Verify the STARK samples](stark/README.md)　·　[Compare the earlier Groth16 study](evidence/README.md)　·　[Check the issuance standard](../../standards/pq-signed/README.md)

## What happens to a million tokens?

The proposal keeps wrapping optional. The existing token contract, supply and trading pools stay in place. Projects can participate without relaunching their tokens.

1. **Wrap.** The holder deposits the chosen amount into a contract and receives an inscription. The contract holds the tokens. The chain records encrypted inscription data and a commitment that lets the holder check it.
2. **Transfer.** Alice wraps one million tokens and transfers 300,000 to Bob within the pool. Her original inscription is spent. Two new inscriptions represent Alice’s remaining 700,000 tokens and Bob’s 300,000. The underlying tokens stay in the pool.
3. **Accrue dividends.** Flap sees the pool as a single holder. The pool allocates distributions by principal held over time. Alice keeps what accrued before the transfer. Bob participates in distributions from the time he receives his inscription.
4. **Redeem.** Each holder chooses a wallet and authorizes the return of their original tokens and accrued rewards with two signatures and a valid proof. The prototype redeems a whole inscription at a time. Wrapped tokens must be redeemed before they can be sold through the existing trading pool.

In our fork test, both simulated distributions occurred after the split. Alice credited her dividends twice. Bob waited until redemption. They recovered **700,000 and 300,000 Quantum Inu** respectively, and received the distributable BNB in a **7 to 3 ratio**. Neither needed a new backup.

The existing Flap tax funds dividends. Wrapping changes who receives the payment and how each holder settles. Pool eligibility, timing, rounding and gas affect the net outcome. Tokens left in a regular wallet remain subject to the original dividend rules. [How Flap accounts for pooled holdings](https://docs.flap.sh/en/flap/v2/developers/flap-infrastructures/flap-token-locker)

## What changes for holders and issuers?

Holders can separate everyday trading from longer-term holdings. Alice can keep some Quantum Inu in her regular wallet for swaps and wrap the rest under independent keys. She takes on the cost of wrapping, generating proofs and redeeming, along with responsibility for the recovery key.

For issuers, the goal is to give existing projects a common set of tools while keeping their contracts and liquidity in place. Wrapping burns no tokens and creates no new source of yield. Explorers will attribute pooled tokens to the contract, so a public holder count alone cannot tell you how many people hold inscriptions.

## What if I change wallets?

Back up one independent recovery key at setup. Each operation that creates a new inscription includes its encrypted data in the transaction logs. On another device, a compatible client can read those logs from a BSC node, decrypt local records, check them and discard spent inscriptions.

In the earlier Groth16 study we disabled the original wallet and started fresh processes with the initial recovery key, public contract configuration and chain history. A different wallet submitted each redemption. Recovery required no project backend or signature from the original wallet. Physical device changes and large history scans still need testing.

**One backup controls both keys.** Keep the recovery secret separate from your wallet seed. Protection begins when the deposit settles. Tokens redeemed to an [ordinary EOA](https://docs.bnbchain.org/post-quantum/phase-0/overview/) follow that wallet’s signing rules again.

## Who signs, and what stays public?

| Stage | Authorization and visibility |
| --- | --- |
| Issuance | The platform signs the launch terms with ML-DSA-65 and SLH-DSA-SHA2-128s. Anyone can [check the issuance record](https://github.com/pqverify/pq-launch-verify). |
| Inscription operations | The client derives two signing keys for each inscription. Transfers, dividend credits and redemptions require both holder signatures. The signed message binds the chain, pool, action, outputs and redemption address. A separate wallet can pay gas. |
| Inside the pool | A zero-knowledge proof lets the contract check principal, earnings and spending without publishing individual transfer amounts or dividend credits. Operation types, signing public keys, timing and the gas payer remain visible. |
| Deposits and redemptions | The public wallet addresses and amounts are visible. Timing, unusual amounts and small groups can still reveal connections. |

An inscription here is an encrypted record of a position. A wallet identifies its inscriptions by decrypting them. The prototype creates no public ERC-721 ownership record and leaves the original token’s transfer rules intact.

## What can anyone verify from issuance to redemption?

At deposit the client signs with a fresh temporary key pair for each scheme. The resulting inscription is bound to the holder’s keys. The holder signs transfers, dividend credits and redemptions. The ERC-20 approval and outer transaction still use ordinary wallet signatures.

| Evidence | Result | Inspect |
| --- | --- | --- |
| Quantum Inu issuance on BSC mainnet | Nine checks passed, including both platform signatures | [Issuance](evidence/issuance.json) |
| Direct zk-STARK verification · local fork | 12 signatures, six proofs and six tree updates verified offline | [Replay](stark/README.md) |
| Earlier Groth16 study · local fork | 12 signatures and six Groth16 proofs verified offline | [Earlier replay](evidence/replay.mjs) |
| Groth16 study signatures on Chapel | All 12 passed. Changing one bit of each message produced 12 rejections. | [Chapel](evidence/chapel.json) |

Each step has a checkable authorization and, for pool operations, a proof of the accounting update. A verifier can check the samples without learning the private transfer amount from the proof. These checks do not reconstruct a holder’s entire history. The [STARK rules](stark/verifier/src/rules.rs) are public. Full pool execution and recovery are separate from sample verification.

### How does this carry over to Hooke?

**Existing inscription signatures can be rechecked independently, without waiting for a platform switch.** Once both native interfaces are available on BSC mainnet, anyone can submit the original public keys, digests and signatures to `0x71` and `0x72` through read-only calls. Holders need no new signature, wrapping transaction or on-chain gas payment. We rehearsed this on Chapel with the earlier Groth16 samples. Both interfaces returned empty data in the [mainnet sample](evidence/mainnet.json), so there was no native mainnet verdict.

The fork prototype uses EVM verifiers for new operations. We plan to support a switch to native execution after testing, with existing inscriptions and recovery keys preserved. Spending through that switch still needs testing. The pool’s ZK verifier remains a separate check.

## From Quantum Inu to every PQ Launcher token

The plan is a single entry point that checks the issuance record for each contract address. Each token will have separate accounting for principal, rewards and payout assets. The intended scope includes existing and future V1 launches.

At [BSC block 141839559](https://bscscan.com/block/141839559), [PQ Launcher V1](https://bscscan.com/address/0x1125f4e46065fb260293ec8ac5e3d7ca25593283) listed **84 tokens across seven quote assets**. We read a distinct dividend contract for every token.

| Quote | Tokens inspected | Wrapping tests |
| --- | ---: | --- |
| BNB | 73 | Full fork test for Quantum Inu only |
| BTCB | 4 | Configuration inspected |
| ANTB | 2 | Configuration inspected |
| SPCXB | 2 | Configuration inspected |
| XAUt | 1 | Configuration inspected |
| NVDAB | 1 | Configuration inspected |
| QQQB | 1 | Configuration inspected |

For Quantum Inu, a direct claim paid native BNB. A batch distribution delivered WBNB. The newer pool accounted for both paths before changing balances. Before enabling a token, we plan to check its actual payout asset, precision, dividend allocation after transfers and redemption path.

## What we plan to publish

- **Reproducible experiments.** Release the wrapping contract, ZK circuit, verification and recovery code, build instructions and tests so developers can trace funds and check who can withdraw.
- **Compatibility and recovery results.** Test each quote asset, restore from complete history on a fresh device and redeem with the website offline. Cover invalid recipient data, proofs made stale by new distributions and exits when the external dividend contract is unavailable.
- **Evidence before deposits open.** Publish the proof setup record, independent audit findings, deployment addresses and steps to reproduce the deployed bytecode. The prototype has no admin withdrawal function. The deployed contracts will need a separate review.

**Scope**　The two signatures authorize spending from the wrapped position. We tested Groth16 and direct zk-STARK verification separately for accounting. Only Quantum Inu has completed the full fork study. The prototype is unaudited.

[STARK study](stark/README.md)　·　[Groth16 study](evidence/README.md)　·　[BNB Chain’s post-quantum interfaces](https://docs.bnbchain.org/post-quantum/phase-0/overview/)
