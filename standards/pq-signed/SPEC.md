<p align="right"><strong>English</strong> · <a href="SPEC.zh.md">简体中文</a></p>

# PQ-Signed verification standard

**Draft 0.2** · BSC mainnet · PQ Launch V1 · [Overview](README.md)

This is a public proposal maintained by PQ Launch. Any developer can implement it without registration or a PQ Launch API key. It carries no endorsement from BNB Chain, an explorer or an exchange. This revision covers one issuer profile. Other issuers need a separately documented profile and trust anchors.

## 1. What the mark asserts

For a specific pair of chain ID and token contract address, an independent verifier reconstructed one successful issuance. It verified two platform signatures over the same 32-byte digest, using the keys registered for that issuance. Both the [tax launcher](../../contracts/src/Launcher.sol#L70-L100) and the [CAS20 launcher](../../contracts/src/Cas20Launcher.sol#L83-L117) require both checks before calling Flap.

The two keys may be operated by the same party. The proof establishes neither independent human approvals nor project identity. A screenshot, token name, metadata claim or third-party JSON cannot establish eligibility.

## 2. Select the correct issuer and token

Use the [V1 manifest](../../protocols/bsc-mainnet/v1.json) from a revision you trust. Pin its contents independently of the token or website that asks for a badge.

| Field | Required value |
| --- | --- |
| Chain | BSC mainnet · `56` |
| Tax domain | `PQFlap.Launcher.v1` · version `1` |
| Tax launcher | `0x1125f4e46065fb260293ec8ac5e3d7ca25593283` · from block `141739616` |
| CAS20 domain | `PQFlap.Cas20.v1` · version `1` |
| CAS20 launcher | `0xe2d82e3b4b4e46e49c07dd3e27d6fa22fca33083` · from block `142048138` |
| Registry | `0xbf2d16f6db0827214870d4fc397930505f4a9192` |
| Target | The exact 20-byte token address from the requested chain |
| Manifest SHA-256 | `a8f9c39691a9346cdf0e9b7a5e2f0ba506835fa1b293fecf32e9a53034defb03` |

Read the node’s chain ID. Match addresses by bytes. Never inherit a mark from a symbol, another network, a wrapped token, a liquidity pool or a migration target. A new address requires a fresh check.

## 3. Verify the issuance

Implementations **must** perform all nine checks. The reference uses the bundled [SDK 1.1.0](../../src/index.ts) with the default manifest. Independent implementations may compute the same checks directly.

Read the tax launcher’s record first. If absent, query the CAS20 launcher. Use the domain, deployment block and runtime hash of the launcher that holds the record. A failed read leaves the result unverified.

| Check ID | Required evidence |
| --- | --- |
| `official_launcher` | The matching launcher has a record for this token at or after its deployment block. |
| `official_registry` | The Launcher points to the pinned Registry, which points to the two expected EVM verifiers. |
| `bytecode` | Runtime hashes of the selected launcher, Registry and both EVM verifiers match the manifest. |
| `protocol_version` | The domain and V1 encoding reproduce the recorded digest. |
| `signing_keys` | The launch key version was active at issuance. Verify the historical key hashes, including any version pinned in the manifest. |
| `launch_transaction` | Find the successful `launch` in the recorded block. Match the transaction sender, token, Launcher event, Flap creation data, key version and digest. |
| `signed_parameters` | Reconcile the request, record, deadline at issuance and token fields. Rebuild the digest with the predicted address, metadata, quote, first buy and domain-specific terms below. |
| `ml_dsa_65` | Verify the ML-DSA-65 signature with its registered public key. |
| `slh_dsa_128s` | Verify the SLH-DSA-SHA2-128s signature with its registered public key. |

Use the [exact V1 digest and encoding](../../docs/PROTOCOL.md). Both signatures use the raw 32 bytes and empty context, with no extra hash or wallet prefix. Check historical keys even after a rotation. The Registry’s current `check` function alone is insufficient for history.

- **Tax** signs the tax rate in basis points (100, 200 or 300). The salt contributes through the predicted address.
- **CAS20** signs the salt directly, plus `minOut`, `antiFarmerDays` (0–365), `extensionID` and `keccak256(extensionData)`. A first buy requires positive minimum output. Without a first buy, both amounts must be zero. Only Quantum Inu (`0x19fe6ad4389ec7053fce35d12cd2573148b07777`, the immutable `platformQuote`) uses a nonzero extension ID and nonempty data. The SDK reports a tax rate of zero for this domain.

In the SDK, `launchMode` selects the signing domain (`tax` or `cas20`). The badge output identifies that domain in `protocol` and uses `launchMode` for the verification method at issuance (`EVM` or `NATIVE`).

The SDK reads current contract code and certain token fields as well as historical transaction data. It depends on the RPC provider for accurate data. If those reads conflict, withhold the mark and investigate the underlying record. An unavailable node cannot establish a mismatch.

## 4. Decide which marks to show

Use a fresh, trusted execution. The reference requires `VERIFIED`, exactly nine unique passing checks, a matching token, chain and protocol, and valid launch metadata. Apply the first applicable outcome. Each row gives the complete display, so an empty set clears previous marks.

| Condition | State | Marks | CLI exit |
| --- | --- | --- | ---: |
| Unsupported input chain or malformed address | `OUT_OF_SCOPE` | None | 4 |
| RPC on the wrong chain, untrusted manifest or inconsistent target | `UNVERIFIABLE` | None | 3 |
| SDK reports `FAILED` | `FAILED` | None | 1 |
| No V1 record and runtime hashes match | `NO_V1_RECORD` | None | 2 |
| Required evidence missing, malformed or incomplete | `UNVERIFIABLE` | None | 3 |
| Otherwise passing report contradicted by an explicit EVM rejection or native `INVALID` | `CONFLICT` | None | 1 |
| All issuance checks pass and both mainnet native checks return `PASS` | `SIGNED_NATIVE` | PQ-Signed + Native Verified | 0 |
| All issuance checks pass, native replay incomplete without rejection | `SIGNED` | PQ-Signed | 0 |

The extra EVM replay is optional. A missing replay can be tolerated. A returned `false` suspends display under this draft. The SDK normally converts native `INVALID` into a failed signature check. Keep the distinction between no V1 record and a failed check.

### Native replay has a separate answer

Use read-only mainnet calls to `0x71` for ML-DSA-65 and `0x72` for SLH-DSA-SHA2-128s. Check key and signature lengths before packing the original public key, digest and signature, in that order. See [BNB Chain’s interface](https://docs.bnbchain.org/post-quantum/phase-0/integration/).

- Only a successful call returning exactly 32 bytes encoding `1` earns `PASS`. Both must pass for the second mark.
- A full zero word rejects the signature. The SDK treats other unexpected nonempty answers as `INVALID` too. Empty `0x` yields `NOT_ACTIVE`. A missing RPC result yields `RPC_ERROR`. Neither of the latter two proves rejection.
- Keep `launchMode`, `registryModeNow` and `mainnetNative` separate. An old EVM launch can earn both marks while the Registry is still in EVM mode. Testnet data and simulated results cannot earn the mainnet mark.

## 5. Render and refresh

Show the [gold badge](assets/pq-signed.svg) or [compact mark](assets/pq-signed-mark.svg) next to the exact address. Display the [native badge](assets/native-verified.svg) only alongside the gold one. Supply accessible text and a link to a detail view with the chain, full address, issuance block, two algorithms, checks and independent replay instructions. The detail view must identify PQ Launch as the issuer profile.

On a chain or address change, clear previous marks before starting another check. Ignore late results for earlier requests. An integrator that caches must scope by chain, token, profile and policy version, show the observation time and define an expiry. At expiry or on contradictory data, remove the stale verdict until rechecked. A saved report must be labeled historical.

## 6. Reference implementation and conformance

Use `verifyBadge(chainId, ca, { rpc })` from [badge.mjs](badge.mjs) on a trusted host. The bundled SDK and RPC URL are the only runtime inputs besides chain and CA. Supply the node configuration yourself. The helper `assess` is a display policy for in-process reports. Never use it to authenticate external data.

The output contains `standard`, `state` and `badges`. Positive results also return the normalized token, protocol, chain ID, launch block, key version, digest, verification modes, SDK version, two native results and a verification link. Store the local observation time separately. SDK and CLI reports use different field layouts. Use [check.mjs](check.mjs) for the display decision.

```sh
node --test test/verify.test.mjs standards/pq-signed/badge.test.mjs
node scripts/check.mjs
```

The [tests](badge.test.mjs) use a fixture derived from the [first tax issuance](../../reports/first-launch.json) and synthetic CAS20 cases to exercise the display rules. The CAS20 cases make no claim about a live launch. The [original tax signatures](../../testvectors/mainnet.json) and [replay instructions](../../labs/pre-to-native/README.md) are available separately. Only a live check describes current network behavior.

Future rules that change eligibility require a new policy version. This draft adds no on-chain permission and changes no existing token contract.
