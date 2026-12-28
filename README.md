<p align="center"><strong>简体中文</strong>　·　<a href="README.en.md">English</a></p>

# PQ Launch Pre｜BSC 主网代币发行的后量子双签实验

**发行时，平台签名。封装后，持有人签名。**

[量子狗的主网发行记录](labs/pq-inscription/evidence/issuance.json)里，两份后量子签名确认了代币的发行条件。[PQ Inscription 提案](labs/pq-inscription/README.zh.md)让持有人用自己的两份签名支配已封装的代币和分红。留在普通钱包的部分照常交易。

在 BSC 本地分叉上，一位持有人封装了 100 万枚量子狗，随后将其中 30 万枚转给另一人。两人分别向新地址赎回 70 万和 30 万枚原币及各自的分红。赎回时无需原钱包签名。封装池逐笔核验双签和 zk-STARK 证明。仅凭原钱包私钥无法满足赎回条件。

**[查看提案](labs/pq-inscription/README.zh.md)　·　[复验 12 份签名和 6 份 STARK 证明](labs/pq-inscription/stark/README.zh.md)　·　[查看五轮分红](labs/pq-inscription/stark/README.zh.md#settlement)**

> **进度**　计划在本次提案更新发布后的 24 小时内反复测试并上线前端预览。暂未开放真实存款。

[![PQ-Signed](standards/pq-signed/assets/pq-signed.svg)](standards/pq-signed/README.zh.md)

**[PQ-Signed 开放验证标准 · 公开草案 0.2](standards/pq-signed/README.zh.md)**

同名代币可以复制头像和标识。输入合约地址，就能查清两份后量子签名授权了哪一次发行。钱包、区块浏览器和行情平台可以独立核验，并在对应地址旁展示可点击的标识。

[复验首笔发行](standards/pq-signed/README.zh.md) · [九项核验与展示规则](standards/pq-signed/SPEC.zh.md) · [第三方接入代码](standards/pq-signed/badge.mjs)

## 一个地址，复验两种发行

把**代币合约地址**交给 `node verify.mjs <CA>`。SDK 1.1.0 会查找发行记录，按对应协议重建签名消息，并用同一套登记公钥核验 ML-DSA-65 和 SLH-DSA-SHA2-128s。旧税币沿用原始交易和签名，无需迁移。

| 发行方式 | 返回的协议 | 双签绑定的特有条件 |
| --- | --- | --- |
| [税币](contracts/src/Launcher.sol) | `PQFlap.Launcher.v1` | 买卖税率 |
| [CAS20](contracts/src/Cas20Launcher.sol) | `PQFlap.Cas20.v1` | 最低到账、保护期、盐值和扩展数据 |

CAS20 的代币买卖税为零。首购以 BNB 或量子狗直付时，发射器都会检查发币人实际收到的代币是否达到签名约定的下限。两种发行都要通过九项核验，才可展示 PQ-Signed。

[CAS20 主网部署 · 区块 142048138](https://bscscan.com/tx/0x33a26d90168afabc39a1ade513a6d98f61f6d9179d84fcc639c2a953ca56e8b0) · [签名规则](docs/PROTOCOL.md#cas20) · [ABI](contracts/abi/PQCas20Launcher.json) · [五份合约代码比对](docs/contract-check.md)

---

**在 BSC 主网区块 141740444，发行合约通过两个 EVM 验签器验证了首币的两份后量子签名，随后调用 Flap 创建代币。**

> **旧币原生复验无需等待 PQ Launch 切换。** BSC 主网两个原生验签接口可用后，即使 Registry 仍处于 EVM 模式，任何人也能复验已有 V1 代币的发行双签。切换后发行的 V1 新币从发行时就走原生验签。[查看 Chapel 演练和复验方法](labs/pre-to-native/README.zh.md)。

[实测报告](reports/first-launch.md)　·　[原始返回值](reports/first-launch.json)　·　[合约源码](contracts/src/)　·　[验签规则](docs/PROTOCOL.md)　·　[隐私说明](docs/PRIVACY.md)

![PQ Launch Pre，区块 141740444。首币两份原始签名通过，注册合约返回 1，Flap 创建代币](docs/assets/issuance.png)

## 主网原生接口还没启用，为什么已经能验签？

**BSC 早已能运行智能合约。** 两种后量子签名都有公开的算法规范。开发者能把验证步骤写成 EVM 字节码，部署到普通合约地址。发行交易执行时，节点按这些指令计算签名是否有效。代价是需要更多 Gas。

**Hooke 将两种验签算法内置到 BSC 客户端。** 激活后，合约可以把公钥、消息和签名交给 `0x71` 或 `0x72`。BNB Chain 在 [Phase 0 官方说明](https://docs.bnbchain.org/post-quantum/phase-0/overview/) 中直接比较了原生验签与 EVM 字节码执行的成本，也说明应用可以自行要求两种签名同时通过。

| 验签算法 | 这笔主网交易实际调用的 EVM 合约 | 该调用实耗 Gas | Hooke 原生接口及文档定价 |
| --- | --- | ---: | ---: |
| SLH-DSA-SHA2-128s | [0xaa9b…5011](https://bscscan.com/address/0xaa9b58ff401a68c546c6367549f37a8e91d45011) · [上游实现](https://github.com/glaux-eth/slh-dsa-verifier) | 773,265 | `0x72` · 30,000 |
| ML-DSA-65 | [0xaf96…7126](https://bscscan.com/address/0xaf966d966d97883a8bb52f57a8933ac36fb77126) · [上游实现](https://github.com/eth-act/ml-dsa-fv) | 3,509,932 | `0x71` · 9,000 |

[官方网络时间表](https://docs.bnbchain.org/post-quantum/phase-0/overview/#network-availability)在 2026 年 12 月 27 日列明，Chapel 已于 12 月 21 日激活 Hooke，主网激活时间当时仍待确定。下文采用固定区块记录，网络升级后仍可区分发行时与今天的状态。

左侧数字来自[发行调用轨迹](reports/first-launch.json)的两个子调用。右侧是官方公布的预编译单次定价。两列都不代表整笔发币成本。本次发行使用 EVM 验签器。

## 只用一个代币地址复验

本次发行来自 [PQLauncher](https://bscscan.com/address/0x1125f4e46065fb260293ec8ac5e3d7ca25593283)。在主网区块 141740646，`tokens(0)` 指向下方 CA，`tokenCount()` 返回 1。[四个合约及首币核验结果](reports/first-launch.md)可供交叉检查。

下载并解压仓库，在根目录使用 Node.js 22 运行以下命令。验签 SDK 已打包，无需安装依赖、连接钱包或支付 Gas。

```sh
node verify.mjs 0xce116a7e137bcc72f32f721a8004b7603a037777
```

命令行从 BSC 定位原始发行交易，核对合约代码和历史公钥，重建发行摘要，并在本地分别验签。也可以输入本项目两个 V1 发射器发行的其他代币地址。无需提供交易哈希或访问项目后端。

> [!IMPORTANT]
> `VERIFIED` 表示本协议的 9 项发行核验通过。原生验签结果单独显示。对于这笔发行，请先看 `launchMode = EVM`，再看 `mainnetNative` 的独立结果。

## 怎样确认两份签名缺一不可？

[Launcher](contracts/src/Launcher.sol#L78-L97) 在调用 Flap 前要求 `registry.check` 成功。[Registry](contracts/src/PQRegistry.sol#L129-L140) 检查密钥版本、公钥哈希和两份签名，返回 `ml && slh`。只改动任意一份签名中的一位，主网组合校验就从 1 变成 0。

| 网络及固定区块 | 原始签名 | 只改摘要的一位 | 结论 |
| --- | --- | --- | --- |
| BSC 主网 EVM · 141740765 | 1 / 1 | 0 / 0 | 两个合约都接受原文、拒绝改动 |
| Chapel 原生 · 150866939、150866946 | 1 / 1 | 0 / 0 | 相同公钥、摘要和签名得到相同判断 |
| BSC 主网原生 · 141740765 | `0x` / `0x` | `0x` / `0x` | 两个地址都未提供验签结果 |

**空返回不算通过。** [合约第 97–105 行](contracts/src/PQRegistry.sol#L97-L105)要求调用成功、返回恰好 32 字节且数值为 1。32 字节的 0 表示拒绝。`0x` 为零字节。判定规则见 [BNB Chain 接入指南](https://docs.bnbchain.org/post-quantum/phase-0/integration/)。

<details>
<summary><strong>复现 22 个历史回包、检查最新状态或核对原始调用顺序</strong></summary>

| 命令 | 目的 |
| --- | --- |
| `node scripts/check.mjs` | 比对本次发布的文件校验值 |
| `node --test test/verify.test.mjs` | 离线验证两份签名和单比特改动对照 |
| `node replay.mjs` | 固定区块核对首币索引和数量，再复查 22 个验签回包，包含空返回 |
| `node replay.mjs --live` | 以当前区块探测主网和 Chapel |
| `node replay.mjs --trace` | 按 CA 核对四个调用帧，可用 `BSC_TRACE_RPC_URL` 指定历史追踪节点 |
| `node verify.mjs 0xce116a7e137bcc72f32f721a8004b7603a037777 --json --out my-report.json` | 导出精简报告，已有文件不会被覆盖 |

[结果码与节点要求](docs/PROTOCOL.md#results) · [公开签名样本](testvectors/mainnet.json) · [回放编码](lib/cases.mjs)

</details>

<details>
<summary><strong>核对官网 SDK 和主网合约代码</strong></summary>

命令行与网页 Worker 使用同一份 SDK。打包时已与项目网页构建目录逐字节比对。网站上线后，读者可对浏览器实际加载的文件计算 SHA-256。

```text
SDK 1.1.0 · SHA-256
ffb8bd33a421e9518960d7ff39bafac5799f2096aa9f14778ac3275d3efc214a
```

[构建和比对方法](docs/PROTOCOL.md#build) · [合约重编译与五份代码比对](docs/contract-check.md) · [V1 协议清单](protocols/bsc-mainnet/v1.json)

</details>

## 主网发行验证的范围

主网发行记录验证平台签署的发行条件。普通钱包仍用 ECDSA 交易。[PQ Inscription 提案](labs/pq-inscription/README.zh.md)另行测试持有人对已封装资产的授权。两条验签路径在公开样本上结果一致，实验合约尚未独立审计。

[主仓库 MIT 许可](LICENSE) · [STARK 复验器 AGPL](labs/pq-inscription/stark/verifier/LICENSE) · [第三方许可](THIRD-PARTY-NOTICES.txt) · [验签器源码版本与许可](contracts/verifiers/)
