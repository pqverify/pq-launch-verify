<p align="center"><a href="README.md">简体中文</a>　·　<strong>English</strong></p>

# PQ Launch Pre | Dual post-quantum authorization on BSC

**The platform signs the launch. Holders sign each spend.**

[Quantum Inu’s issuance record](labs/pq-inscription/evidence/issuance.json) shows two post-quantum signatures over the launch terms. The [PQ Inscription proposal](labs/pq-inscription/README.md) gives holders their own pair of keys to control wrapped tokens and dividends. Tokens left in a regular wallet trade as usual.

On a local BSC fork, one holder wrapped a million Quantum Inu and transferred 300,000 to another holder. They redeemed 700,000 and 300,000 tokens plus dividends to new addresses without a signature from the original wallet. The pool checked two signatures and a zk-STARK proof at each step. The original wallet key alone cannot authorize redemption.

**[Read the proposal](labs/pq-inscription/README.md)　·　[Verify 12 signatures and 6 STARK proofs](labs/pq-inscription/stark/README.md)　·　[Inspect five dividend rounds](labs/pq-inscription/stark/README.md#settlement)**

> **Progress**　We plan to repeat the tests and publish a frontend preview within 24 hours of this proposal update. Deposits remain closed.

[![PQ-Signed](standards/pq-signed/assets/pq-signed.svg)](standards/pq-signed/README.md)

**[PQ-Signed open verification standard · Public draft 0.2](standards/pq-signed/README.md)**

Anyone can copy a ticker or a badge. Start with the contract address to check exactly which launch both post-quantum signatures authorized. Wallets, explorers and trading apps can run the same checks and link each badge to the evidence.

[Try a real launch](standards/pq-signed/README.md) · [Nine checks and display rules](standards/pq-signed/SPEC.md) · [Integration code](standards/pq-signed/badge.mjs)

## One token address, two launch protocols

Run `node verify.mjs <CA>` with the **token address**. SDK 1.1.0 finds the launch record, reconstructs the message for that protocol and checks both ML-DSA-65 and SLH-DSA-SHA2-128s against the shared key registry. Existing tokens keep their original signatures and need no migration.

| Launch | Protocol returned | Additional terms covered by both signatures |
| --- | --- | --- |
| [Tax token](contracts/src/Launcher.sol) | `PQFlap.Launcher.v1` | Trading tax rate |
| [CAS20](contracts/src/Cas20Launcher.sol) | `PQFlap.Cas20.v1` | Minimum received, protection period, salt and extension data |

CAS20 tokens have zero buy and sell tax. Whether the creator pays in BNB or directly in Quantum Inu, the launcher checks the amount the creator actually receives against the signed minimum. Both protocols require all nine issuance checks for PQ-Signed.

[CAS20 deployment · BSC block 142048138](https://bscscan.com/tx/0x33a26d90168afabc39a1ade513a6d98f61f6d9179d84fcc639c2a953ca56e8b0) · [Signing rules](docs/PROTOCOL.md#cas20) · [ABI](contracts/abi/PQCas20Launcher.json) · [Runtime comparison](docs/contract-check.md)

---

**Before native verification was available on BSC mainnet, the first launch passed two on-chain post-quantum signature checks. Flap created the token only after both checks succeeded.**

> **Existing tokens can be reverified without waiting for PQ Launch to switch.** Once both native verifiers are live on BSC mainnet, anyone can recheck a V1 launch, even while the Registry still uses EVM. V1 tokens issued after the switch use native verification from launch. [See the Chapel rehearsal and verify a token](labs/pre-to-native/README.md).

[Evidence](reports/first-launch.json)　·　[Report in Chinese](reports/first-launch.md)　·　[Contracts](contracts/src/)　·　[Protocol manifest](protocols/bsc-mainnet/v1.json)　·　[Privacy](docs/PRIVACY.md#english)

![PQ Launch Pre at block 141740444. Both signatures passed, the registry returned one and Flap created the token](docs/assets/issuance-en.png)

## How could this work before Hooke?

**BSC already executes smart contracts.** Both signature schemes have public specifications. Developers can implement their verification steps in EVM bytecode and deploy that code at ordinary contract addresses. When the launch transaction runs, BSC nodes execute those instructions. The trade-off is higher gas consumption.

**Hooke adds built-in verification to BSC clients.** Once active, contracts can send a public key, message and signature to `0x71` or `0x72`. BNB Chain's [Phase 0 overview](https://docs.bnbchain.org/post-quantum/phase-0/overview/) compares native verification with EVM execution and describes how an application can require both signatures.

| Scheme | EVM contract used at issuance | Gas used by that call | Hooke precompile and published gas cost |
| --- | --- | ---: | ---: |
| SLH-DSA-SHA2-128s | [0xaa9b…5011](https://bscscan.com/address/0xaa9b58ff401a68c546c6367549f37a8e91d45011) · [Source](https://github.com/glaux-eth/slh-dsa-verifier) | 773,265 | `0x72` · 30,000 |
| ML-DSA-65 | [0xaf96…7126](https://bscscan.com/address/0xaf966d966d97883a8bb52f57a8933ac36fb77126) · [Source](https://github.com/eth-act/ml-dsa-fv) | 3,509,932 | `0x71` · 9,000 |

On 27 December 2026, the [network schedule](https://docs.bnbchain.org/post-quantum/phase-0/overview/#network-availability) listed Chapel as active since 21 December, with mainnet activation still pending. The fixed blocks below preserve the historical distinction as networks change.

The EVM figures come from the two child frames in the [issuance trace](reports/first-launch.json). Native figures are the documented prices per precompile call. Neither column describes the full cost of launching a token. This launch used the EVM contracts.

## Verify with a token address

At block 141740646, the [Launcher](https://bscscan.com/address/0x1125f4e46065fb260293ec8ac5e3d7ca25593283) returned this address at index 0 and a token count of 1. [The manifest](protocols/bsc-mainnet/v1.json) pins the four contracts involved in that launch and the additional CAS20 launcher.

Download the repository, open its root in a terminal and run this command with Node.js 22. The SDK is bundled. No installation, wallet or gas payment is required.

```sh
node verify.mjs 0xce116a7e137bcc72f32f721a8004b7603a037777
```

The CLI locates the original transaction on BSC, checks the receipt, runtime code and historical public keys, reconstructs the issuance digest and verifies both signatures locally. Any token issued by either V1 launcher in this project can be checked this way. No transaction hash or project API is required.

> [!IMPORTANT]
> `VERIFIED` covers nine issuance checks. Native verification has its own status. For this launch, read `launchMode = EVM` separately from the current `mainnetNative` result.

## How do we know both signatures mattered?

The [Launcher](contracts/src/Launcher.sol#L78-L97) requires a positive result from `registry.check` before it calls Flap. The [Registry](contracts/src/PQRegistry.sol#L129-L140) checks the key version and public key hashes and returns `ml && slh`. Flipping a single bit in either signature changed the registry's answer from 1 to 0.

| Network and pinned block | Original pair | One bit changed in the digest | Observation |
| --- | --- | --- | --- |
| BSC mainnet EVM · 141740765 | 1 / 1 | 0 / 0 | Both contracts accepted the original and rejected the change |
| Chapel native · 150866939 and 150866946 | 1 / 1 | 0 / 0 | The same keys, digest and signatures gave matching results |
| BSC mainnet native · 141740765 | `0x` / `0x` | `0x` / `0x` | No native verdict at that block |

**Empty output cannot pass.** [Registry lines 97–105](contracts/src/PQRegistry.sol#L97-L105) require a successful call and exactly 32 bytes representing the integer 1. A full zero word is a rejection. `0x` contains zero bytes. See the [BNB Chain integration guide](https://docs.bnbchain.org/post-quantum/phase-0/integration/).

<details>
<summary><strong>Reproduce 22 historical responses, query live state or compare the trace</strong></summary>

| Command | Purpose |
| --- | --- |
| `node scripts/check.mjs` | Check the published file hashes |
| `node --test test/verify.test.mjs` | Verify signatures and one-bit controls offline |
| `node replay.mjs` | Check the first token and count, then compare 22 verification responses at fixed blocks |
| `node replay.mjs --live` | Probe mainnet and Chapel at current blocks |
| `node replay.mjs --trace` | Locate the launch and compare four frames using an RPC with historical callTracer support |
| `node verify.mjs 0xce116a7e137bcc72f32f721a8004b7603a037777 --json --out my-report.json` | Write a reduced report to a new file |

Set `BSC_RPC_URL` and `CHAPEL_RPC_URL` locally to select other endpoints. Set `BSC_TRACE_RPC_URL` to use a separate trace provider. Only `PASS` confirms a native signature. A historical `MATCH_EMPTY_SNAPSHOT` means the node reproduced empty data. A live run exits with code 3 if native verification is unavailable. The offline vector alone cannot establish provenance. [Public vector](testvectors/mainnet.json) · [Input builder](lib/cases.mjs)

</details>

<details>
<summary><strong>Compare the website SDK and deployed contracts</strong></summary>

The CLI and web worker import the same SDK. At packaging, the copy in the project’s website build matched byte for byte. Compare this SHA-256 with the exact file loaded in your browser.

```text
SDK 1.1.0 · SHA-256
ffb8bd33a421e9518960d7ff39bafac5799f2096aa9f14778ac3275d3efc214a
```

To rebuild the SDK in a clean checkout, run `npm ci --ignore-scripts --no-audit --no-fund`, `npm run build` and `npm test`. Compare `dist/pq-verify.mjs` and `dist/worker.mjs` with [these hashes](dist/SHA256SUMS). The Git commit field in `build.json` may change on rebuild.

To check contract code in the same disposable checkout, install `solc@0.8.26` with `npm install --no-save --package-lock=false --ignore-scripts --no-audit --no-fund solc@0.8.26` and run `node scripts/contracts.mjs`. The [script](scripts/contracts.mjs) compares published compilation inputs, deployment bytecode, reconstructed immutables and live runtime code. It does not deploy contracts.

</details>

## Scope of mainnet issuance verification

The mainnet record verifies the terms signed by the platform at issuance. Regular wallets still use ECDSA. The [PQ Inscription proposal](labs/pq-inscription/README.md) separately tests holder authorization for wrapped assets. The verification paths agreed on the published samples. The prototype contracts have not been independently audited.

[MIT license](LICENSE) · [STARK verifier AGPL](labs/pq-inscription/stark/verifier/LICENSE) · [Third-party notices](THIRD-PARTY-NOTICES.txt) · [Verifier licenses](contracts/verifiers/)
