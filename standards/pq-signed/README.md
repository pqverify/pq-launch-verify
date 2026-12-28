<p align="right"><strong>English</strong> · <a href="README.zh.md">简体中文</a></p>

# PQ-Signed

[![PQ-Signed](assets/pq-signed.svg)](https://pqverify.xyz/verify?ca=0xce116a7e137bcc72f32f721a8004b7603a037777)

**Did both post-quantum signatures authorize the launch of this exact token?**

PQ-Signed is an open standard for answering that question from a BNB Smart Chain contract address. It gives wallets, explorers and trading apps a common rule for displaying a badge that anyone can check independently.

**Public draft 0.2** · PQ Launch V1 · BSC mainnet · [MIT](../../LICENSE)

[Verify the first launch](https://pqverify.xyz/verify?ca=0xce116a7e137bcc72f32f721a8004b7603a037777) · [Read the standard](SPEC.md) · [Get the badges](assets/) · [Review the code](badge.mjs)

## Why we built it

Two tokens can share a name, ticker and logo. Even the badge artwork can be copied. How can a holder tell which launch the signatures belong to?

With PQ Launch V1, two platform keys sign the same launch terms, including the predicted token address, quote asset and first buy. The [tax launcher](../../contracts/src/Launcher.sol#L70-L100) binds the tax rate. The [CAS20 launcher](../../contracts/src/Cas20Launcher.sol#L83-L117) binds the minimum output, anti-farmer period, salt and extension data. Each checks both signatures before calling Flap.

Draft 0.2 covers both launchers. The verifier finds the issuance record and returns the matching signing domain in `protocol`. The badge has the same meaning for both.

PQ-Signed makes that decision reproducible. Give the verifier a contract address. It finds the original transaction, rebuilds the signed message and checks both signatures against the keys registered at the time. You can run it even if the PQ Launch website is offline.

## Where to use it

- **Holders** can look up a token by address and inspect the nine checks behind its badge.
- **Wallets and trading apps** can show the badge beside a verified address and link to its evidence.
- **Explorers and indexers** can run the [reference implementation](badge.mjs) on their own nodes or implement the [published rules](SPEC.md) independently. No PQ Launch API key is required.

## What the badges mean

| Display | Required evidence |
| --- | --- |
| ![PQ-Signed](assets/pq-signed.svg) | All nine issuance checks pass, including **ML-DSA-65** and **SLH-DSA-SHA2-128s** over the same message. |
| ![PQ-Signed](assets/pq-signed.svg) ![Native Verified](assets/native-verified.svg) | Both original signatures also pass BSC mainnet’s native verifiers. The green badge always accompanies the gold one. |
| No badge | Inspect the result to distinguish a missing V1 record, incomplete evidence, a failed check or conflicting results. |

**Scope matters.** Both tokens in a same-ticker pair could qualify independently. PQ-Signed verifies issuance authorization only. It does not establish brand ownership, certify contract safety or protect later transfers. PQ Launch maintains this proposal independently of BNB Chain.

## Try a real launch

Start with the [first public sample](../../reports/first-launch.json), issued at BSC block **141740444**. You need Git, Node.js 22 and access to a BSC RPC. The repository includes the verifier. No package install, wallet connection or gas payment is required.

```sh
git clone https://github.com/pqverify/pq-launch-verify.git
cd pq-launch-verify
node standards/pq-signed/check.mjs 0xce116a7e137bcc72f32f721a8004b7603a037777
```

The command returns a display decision. Here are the key fields for the [recorded sample](../../reports/first-launch.json).

```json
{
  "state": "SIGNED",
  "badges": ["PQ-Signed"],
  "launchBlock": "141740444",
  "launchMode": "EVM"
}
```

To inspect all nine checks, run the following command from the same directory. Both commands query live data. If the default node cannot retrieve the launch block or receipt, set `BSC_RPC_URL` to a trusted node with that history.

```sh
node verify.mjs 0xce116a7e137bcc72f32f721a8004b7603a037777 --json
```

## What changes with Hooke?

**Existing V1 tokens can be rechecked as soon as both native verifiers are available on BSC mainnet, even before PQ Launch switches.** The verifier reuses the original keys, message and signatures in read-only calls. Holders do not need to sign again, move tokens or pay gas.

In the [Chapel rehearsal](../../labs/pre-to-native/README.md), both native checks passed while the test Registry still used EVM. Only a successful replay on BSC mainnet qualifies for the green badge. See [BNB Chain’s verification interface](https://docs.bnbchain.org/post-quantum/phase-0/integration/).

## Add it to a token list

```js
import { verifyBadge } from './standards/pq-signed/badge.mjs'

const result = await verifyBadge(56, '0xce116a7e137bcc72f32f721a8004b7603a037777')
console.log(result.state, result.badges)
```

1. Use the chain and contract address from the row being displayed. Run the verifier yourself. Ignore badge claims in token metadata.
2. Show only the returned marks next to that address. Link them to a verification view for that exact token. In compact lists, give the [icon](assets/pq-signed-mark.svg) an accessible name.
3. On refresh, replace the previous result. Clear the marks when verification fails or becomes inconclusive. If only native replay is unavailable, keep a qualifying issuance mark and omit the native mark.

The reference implementation runs locally or on your infrastructure. It uses the bundled SDK and a BSC RPC. The verification link is optional. Integrators can host their own evidence view.

[Decision table and integration requirements](SPEC.md) · [Offline conformance tests](badge.test.mjs) · [Protocol manifest](../../protocols/bsc-mainnet/v1.json) · [Privacy](../../docs/PRIVACY.md#english)

## Feedback on the draft

We welcome independent implementations. To report a difference, include the chain ID, token address, SDK or implementation version, observation block if known, and the check that differed. Keep wallet data and private RPC URLs out of reports.
