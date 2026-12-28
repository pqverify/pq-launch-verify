# PQ Launch V1 · 税币与 CAS20 发行核验

[协议清单](../protocols/bsc-mainnet/v1.json) · [SDK 源码](../src/index.ts) · [回放编码](../lib/cases.mjs) · [样本](../reports/first-launch.md)

## 从 CA 定位原交易

1. 锚定 BSC 主网链 ID 56 和仓库中的 V1 协议清单。用 `eth_getCode` 取 Launcher、Registry、ML 和 SLH 验签器的运行时代码，对字节计算 Keccak-256，与清单逐一比对。SDK 使用当前代码。若要独立核查历史状态，可在发行区块再次读取代码。清单的可信来源需要读者自行确认。
2. 先在 `contracts.launcher` 上读取 `record(token)`。仅当记录区块为 0 时，再查 `cas20.launcher`。使用找到记录的发射器及其签名域。读取失败时返回 `UNVERIFIABLE`。核对 `launcher.registry()`、`registry.mlEvm()`、`registry.slhEvm()` 的地址。清单中的 “official” 仅指本项目 V1。
3. 通过 `eth_getBlockByNumber` 读取记录区块的完整交易，按交易目标、`launch` 选择器（税币 `0xa6d66738`，CAS20 `0x8eeafc53`）、请求中的 CA 和成功回执定位原交易。[税币 ABI](../contracts/abi/PQLauncher.json) 和 [CAS20 ABI](../contracts/abi/PQCas20Launcher.json) 分别定义了请求和签名元组。该版本限定普通钱包直接调用。
4. 检查发起地址、`Launched` 事件、摘要和密钥版本。SDK 按 Flap Portal 的日志地址及 `TokenCreated` 数据结构匹配代币、创建合约、名称、代号与元数据。可额外根据 [IPortal.sol](../contracts/src/flap/IPortal.sol) 检查事件主题和调用轨迹。九项核验不要求节点支持调用追踪。
5. 从 `registry.keySet(0, keyVersion)` 取发行时有效的公钥哈希。要求激活区块不晚于发行区块，退役区块为零或不早于发行区块。校验输入公钥的 Keccak-256。清单已列出的版本还必须与清单一致，后续版本依赖注册合约的历史记录。
6. 交叉核对请求、记录以及代币的 `name()`、`symbol()`。税币还读取 `metaURI()` 和 `buyTaxRate()`，CAS20 读取 `contractURI()`。检查发行区块时间不超过截止时间。当前读取值变化可能影响复核结果。

## 摘要与签名

`H` 为 Keccak-256，字符串按原始 UTF-8 字节计算。`encode` 为 Solidity 的 `abi.encode`。[V1 清单](../protocols/bsc-mainnet/v1.json)的顶层 `digest` 描述税币。CAS20 的协议名和合约信息在 `cas20` 下。

### 税币

```text
text   = H(encode(H(name), H(symbol), H(meta)))
terms  = H(encode(address quoteToken, uint96 firstBuy, uint16 taxRate,
                  uint64 deadline, uint32 keyVersion))
digest = H(encode(H("PQFlap.Launcher.v1"), uint256 chainId, address launcher,
                  bytes32 slhKeyHash, bytes32 mlKeyHash, address creator,
                  address token, bytes32 text, bytes32 terms))
```

税币的 `salt` 通过目标 CA 受到约束。发射器检查 Flap 返回的 CA。

## CAS20

[主网发射器](https://bscscan.com/address/0xe2d82e3b4b4e46e49c07dd3e27d6fa22fca33083) · [合约源码](../contracts/src/Cas20Launcher.sol) · [SDK 计算方法](../src/index.ts)

`record(token)` 返回 `(digest, deadline, keyVersion, quote, blockNumber, mode, antiFarmerDays, creator, firstBuy, minOut)`。从原交易解码 `launch(request, signatures)`，按以下字段顺序重建摘要。两个协议使用相同的签名元组。

```text
request = (address token, string name, string symbol, string meta, bytes32 salt,
           address quoteToken, uint96 firstBuy, uint128 minOut, uint16 antiFarmerDays,
           uint64 deadline, uint32 keyVersion, bytes32 extensionID, bytes extensionData)

text   = H(encode(H(name), H(symbol), H(meta)))
terms  = H(encode(address quoteToken, uint96 firstBuy, uint128 minOut, uint16 antiFarmerDays,
                  uint64 deadline, uint32 keyVersion, bytes32 extensionID, H(extensionData)))
digest = H(encode(H("PQFlap.Cas20.v1"), uint256 chainId, address cas20Launcher,
                  bytes32 slhKeyHash, bytes32 mlKeyHash, address creator,
                  address token, bytes32 salt, bytes32 text, bytes32 terms))
```

- `extensionData` 按原始字节哈希。量子狗直付时使用非零扩展 ID 和非空扩展数据，`msg.value` 为零。其他底币使用零 ID 和空字节，`msg.value` 等于 `firstBuy`，单位为 wei。
- `antiFarmerDays` 为 0 至 365 天。无首购时 `firstBuy` 和 `minOut` 同为零。首购时二者都大于零，发射器还会检查创建人实际收到的数量。
- CAS20 摘要中没有税率字段。SDK 按该协议返回 `taxRate: 0`。SDK 的 `launchMode` 为 `tax` 或 `cas20`。CLI 和徽章用 `protocol` 区分发行协议，保留 `launchMode` 表示发行时的验签方式（`EVM` 或 `NATIVE`）。

[离线测试](../test/verify.test.mjs)包含一个合成请求。该请求在主网区块 `142049452` 只读调用 `digestOf(request, creator)`，回包与本地 `cas20Digest` 逐字节相同。这个示例只验证编码，未发币。

## 两种协议共用的签名格式

两种纯签名算法都使用同一段 32 字节摘要和空上下文，不加以太坊消息前缀，不对摘要再哈希。

| 算法 | 公钥字节 | 签名字节 | 原生接口 | 原生输入字节 |
| --- | ---: | ---: | --- | ---: |
| [ML-DSA-65 · FIPS 204](https://csrc.nist.gov/pubs/fips/204/final) | 1,952 | 3,309 | `0x71` | 5,293 |
| [SLH-DSA-SHA2-128s · FIPS 205](https://csrc.nist.gov/pubs/fips/205/final) | 32 | 7,856 | `0x72` | 7,920 |

| 入口 | 输入编码 |
| --- | --- |
| 两个 BNB Chain 原生接口 | `pk ‖ digest ‖ sig`，原始字节连接 |
| ML EVM 合约 | `pkM ‖ sigM ‖ digest` |
| SLH EVM 合约 | `0x3187b2d4 ‖ abi.encode(bytes pkS, bytes empty, bytes digest, bytes sigS)` |
| `PQRegistry.check` | `0x99aca62d` 加 ABI 编码的 role、version、digest、签名元组 `(pkS,sigS,pkM,sigM)` |

原生接口见 [BNB Chain Phase 0](https://docs.bnbchain.org/post-quantum/phase-0/integration/)。`verifyNative` 可用来重验原签名。Registry 的执行模式需通过 `activateNative` 单独切换，切换校验管理员双签和正反例。原生接口可用本身不会改变历史发行模式。

## Results

| CLI 状态 | 退出码 | 含义 |
| --- | ---: | --- |
| `VERIFIED` | 0 | V1 的 9 项发行核验均通过 |
| `FAILED` | 1 | 至少一项明确不匹配 |
| `NOT_OFFICIAL` | 2 | 两个 V1 发射器都没有记录。无法据此评价其他协议 |
| `UNVERIFIABLE` | 3 | 数据不全、节点错误或链不符 |
| 参数或写文件错误 | 4 | 核对 CA、RPC 配置和输出文件名 |

`verify.mjs` 的 `evmReplay` 是对 `verifyEvm` 的额外只读复验。`null` 表示没有取得结果。SDK 的九项检查不以该调用成功为前提。`mainnetNative` 的 `PASS` 才表示原生验签通过，`NOT_ACTIVE` 表示数据为空，`RPC_ERROR` 表示没有可用结果。SDK 把非空且不等于完整 32 字节 1 的返回归为 `INVALID`，会打回相应签名检查。查看原始结果时，只有完整的零字才属于明确返回 0。

`replay.mjs` 以 [首币向量](../testvectors/mainnet.json) 重建输入。历史模式先对照首币 `tokens(0)` 与 `tokenCount()`，再比较区块哈希、输入 SHA-256 和回包，退出码 0 代表与快照一致，包含空返回。`--live` 在各组开始时固定当前区块。主网原生接口为空时报告 `NO_NATIVE_VERDICT` 并以 3 退出。对照不一致退出 1，节点缺历史状态或追踪权限退出 3。请逐项阅读输出。`check` 使用当前密钥和模式，轮换后旧版本可能被拒绝。此时请按发行区块和历史公钥复验。

`--trace` 先从 CA 获取原交易，比较测试向量，再用 `debug_traceTransaction` 的 `callTracer` 对照四个指定调用帧。可以单独用 `BSC_TRACE_RPC_URL` 配置支持 `debug_traceTransaction` 的追踪节点，默认使用主网查询节点。节点需要保留历史状态并提供追踪接口。公开 JSON 只含摘要，不具备独立证明区块共识或原始轨迹真实性的能力。

## RPC

| 用途 | 主网 | Chapel |
| --- | --- | --- |
| CA 查询、当前复验及可选追踪 | `bsc-dataseed.bnbchain.org` | `bsc-testnet-dataseed.bnbchain.org` |
| 固定区块复验 | `bsc-rpc.publicnode.com` | `bsc-testnet-rpc.publicnode.com` |

可用 `BSC_RPC_URL` 和 `CHAPEL_RPC_URL` 选择自己的节点，支持 HTTPS 和本机 HTTP。默认公共节点可能不提供历史状态、追踪接口或充足的 Gas 额度。换用独立节点可交叉验证。使用者仍需信任节点及所选协议清单。

## 测试样本

[主网向量](../testvectors/mainnet.json)保留首币地址、发行摘要、公钥和签名。[独立离线向量](../testvectors/offline-vector.json)使用单独的演示密钥和示例文本的 SHA-256 摘要，仅用于算法自检，未绑定任何链上发行。二者均不包含签名私钥。完整发行摘要的重建由 `verify.mjs` 从链上获取必需字段。

## Build

Node.js 22。先在未修改的副本中运行 `node scripts/check.mjs`，再从锁文件重建。

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run build
npm test
node --input-type=module -e "import {createHash} from 'node:crypto'; import {readFileSync} from 'node:fs'; console.log(createHash('sha256').update(readFileSync('dist/pq-verify.mjs')).digest('hex'))"
```

SDK 文件的预期 SHA-256 为 `ffb8bd33a421e9518960d7ff39bafac5799f2096aa9f14778ac3275d3efc214a`。网页构建对应 `/sdk/pq-verify.mjs`、`/sdk/worker.mjs`、`/sdk/build.json` 和 `/protocols/bsc-mainnet/v1.json`。可从浏览器 Network 面板确认实际加载的 URL，再对响应正文计算 SHA-256。对照 [dist/SHA256SUMS](../dist/SHA256SUMS) 和仓库根目录的 [SHA256SUMS](../SHA256SUMS)。仅凭网页自己显示的版本号，无法确认实际执行了该脚本。

原始构建记录的 `commit` 和 `release` 均为空。在 Git 检出目录重建时 `build.json` 会记录当时的提交，并可能改变文件校验值。以 SDK 和 Worker 文件字节为比对对象。哈希只能证明文件内容相同，信任来源仍须独立确认。

[合约重编译与五份链上运行时代码复验](contract-check.md)

**合约材料**　[Standard JSON](../contracts/standard-input/) 包含编译所需的接口和依赖。使用 `solc 0.8.26+commit.8a97fa7a` 与文件内配置，分别通过 `solc --standard-json` 编译。`contracts/src` 便于阅读，不能直接替代含依赖的输入文件。比对部署代码还需处理不可变量和构造参数，可根据清单中的公开部署交易自行获取。报告不承诺已完成全套合约的可复现部署或审计。

上游验签器对应 [ML-DSA 的固定提交](https://github.com/eth-act/ml-dsa-fv/tree/2483b01eba979610fc845ce617af61fb5df93401) 和 [SLH-DSA 的固定提交](https://github.com/glaux-eth/slh-dsa-verifier/tree/975fd5c07bc75635ee93282b52f7f88d0bb3e683)。[运行时代码和上游许可](../contracts/verifiers/)随仓库提供。
