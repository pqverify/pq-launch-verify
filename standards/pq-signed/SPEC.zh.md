<p align="right"><a href="SPEC.md">English</a> · <strong>简体中文</strong></p>

# PQ-Signed 验证标准

**草案 0.2** · BSC 主网 · PQ Launch V1 · [概览](README.zh.md)

PQ Launch 提出并维护这份开放草案。开发者可以独立实现，无需注册或申请 PQ Launch API 密钥。标识不代表 BNB Chain、区块浏览器或交易所的官方认证。本版仅规定 PQ Launch V1 的发行核验规则。其他发行方需要另行公布自己的规则和可信合约清单。

## 1. 标识证明什么

对指定链和指定代币合约地址，验证器找到了成功的发行交易，重建了发行摘要，并用发行时登记的公钥验证了两份签名。两份签名对应同样的 32 字节。[税币发射器](../../contracts/src/Launcher.sol#L70-L100) 和 [CAS20 发射器](../../contracts/src/Cas20Launcher.sol#L83-L117) 都要求两份签名全部通过，才会调用 Flap。

两把密钥可能由同一主体控制。双签无法证明有两名独立审批人，也无法证明项目身份。截图、代币名称、元数据声明或第三方提交的 JSON 都不能直接点亮标识。

## 2. 确定发行方和代币

从自己信任的仓库版本取得 [V1 协议清单](../../protocols/bsc-mainnet/v1.json)，独立固定清单内容。代币和申请展示标识的网页都无权替换它。

| 字段 | 要求 |
| --- | --- |
| 网络 | BSC 主网 · `56` |
| 税币签名域 | `PQFlap.Launcher.v1` · 版本 `1` |
| 税币发射器 | `0x1125f4e46065fb260293ec8ac5e3d7ca25593283` · 部署区块 `141739616` |
| CAS20 签名域 | `PQFlap.Cas20.v1` · 版本 `1` |
| CAS20 发射器 | `0xe2d82e3b4b4e46e49c07dd3e27d6fa22fca33083` · 部署区块 `142048138` |
| Registry | `0xbf2d16f6db0827214870d4fc397930505f4a9192` |
| 验证对象 | 指定链上完整的 20 字节代币地址 |
| 清单 SHA-256 | `a8f9c39691a9346cdf0e9b7a5e2f0ba506835fa1b293fecf32e9a53034defb03` |

先读取节点实际连接的链 ID。地址按字节比较。同名币、其他链的同地址代币、包装代币、交易池或迁移目标都不能继承原标识。新地址必须重新核验。

## 3. 九项发行核验

以下九项**必须全部通过**。参考实现使用仓库内的 [SDK 1.1.0](../../src/index.ts) 和默认清单。其他开发者可以独立实现同样的核验。

先查税币发射器，确认没有记录后再查 CAS20 发射器。以持有该发行记录的发射器为准，匹配它的签名域、部署区块和运行时代码哈希。读取失败时暂不展示标识。

| 检查项 | 必要证据 |
| --- | --- |
| `official_launcher` | 对应发射器中存在该代币的发行记录，发行区块不早于该发射器的部署区块。 |
| `official_registry` | Launcher 引用指定 Registry，Registry 引用指定的两个 EVM 验签器。 |
| `bytecode` | 对应发射器、Registry 和两个 EVM 验签器的运行时代码哈希与清单一致。 |
| `protocol_version` | 使用 V1 域和编码规则，可以重建链上记录的发行摘要。 |
| `signing_keys` | 发行时该密钥版本有效。核对历史公钥哈希，已在清单登记的版本还需与清单一致。 |
| `launch_transaction` | 在发行区块找到成功的 `launch` 交易，匹配发起者、目标代币、Launcher 事件、Flap 创建数据、密钥版本与摘要。 |
| `signed_parameters` | 核对请求、记录、发行时的有效期和代币字段。按预期地址、元数据、底币、首购金额和下列各签名域的参数重建摘要。 |
| `ml_dsa_65` | 用登记的公钥验证 ML-DSA-65 签名。 |
| `slh_dsa_128s` | 用登记的公钥验证 SLH-DSA-SHA2-128s 签名。 |

按 [V1 摘要和编码规范](../../docs/PROTOCOL.md)处理。两种算法使用相同的原始 32 字节和空上下文，不额外哈希，不添加钱包消息前缀。密钥轮换后仍需查发行时的历史密钥，不能仅依赖要求当前版本的 Registry `check`。

- **税币**签署以基点计的税率（100、200 或 300）。盐值通过预期代币地址受到约束。
- **CAS20** 直接签署盐值，同时绑定最低到账 `minOut`、保护天数 `antiFarmerDays`（0–365）、`extensionID` 和 `keccak256(extensionData)`。首购时最低到账必须大于零，无首购时两个金额都为零。只有量子狗底池（合约固定的 `platformQuote`，`0x19fe6ad4389ec7053fce35d12cd2573148b07777`）使用非零扩展 ID 和非空扩展数据。SDK 对 CAS20 返回的税率为零。

SDK 的 `launchMode` 表示发行类型（`tax` 或 `cas20`）。标识脚本用 `protocol` 返回对应签名域，用 `launchMode` 返回发行时的验签方式（`EVM` 或 `NATIVE`）。

SDK 同时读取历史交易、当前合约代码和部分代币字段，依赖 RPC 节点准确返回数据。读数发生冲突时暂停展示并重新核对。节点不可用本身不能证明签名错误。

## 4. 展示规则

接入方应自行运行可信验证器。参考实现要求 `VERIFIED`、九个互不重复的检查项全部通过、代币与协议匹配，且发行信息完整。按下表从上至下判定，命中一行即停止。该行给出应展示的全部标识，无标识时清除之前的结果。

| 条件 | 返回状态 | 展示 | 退出码 |
| --- | --- | --- | ---: |
| 输入链不在范围内或地址格式错误 | `OUT_OF_SCOPE` | 无 | 4 |
| RPC 链不符、清单不可信或目标地址不一致 | `UNVERIFIABLE` | 无 | 3 |
| SDK 返回 `FAILED` | `FAILED` | 无 | 1 |
| 确认运行时代码匹配，且没有该代币的 V1 记录 | `NO_V1_RECORD` | 无 | 2 |
| 必要证据缺失、格式错误或核验未完成 | `UNVERIFIABLE` | 无 | 3 |
| 已通过的报告与额外 EVM 复验明确拒绝或原生 `INVALID` 冲突 | `CONFLICT` | 无 | 1 |
| 发行核验通过，主网两项原生复验均为 `PASS` | `SIGNED_NATIVE` | PQ-Signed + Native Verified | 0 |
| 发行核验通过，原生复验不完整且未明确拒绝 | `SIGNED` | PQ-Signed | 0 |

额外的 EVM 复验允许暂时没有结果。本草案规定，若明确返回 `false` 则暂停展示。SDK 通常已将原生 `INVALID` 计为签名检查失败。请区分「没有 V1 记录」与「核验失败」。

### 主网原生复验单独判定

在 BSC 主网只读调用 `0x71` 验证 ML-DSA-65，调用 `0x72` 验证 SLH-DSA-SHA2-128s。先核对公钥和签名长度，再依次拼接原公钥、摘要和签名。详见 [BNB Chain 接口文档](https://docs.bnbchain.org/post-quantum/phase-0/integration/)。

- 仅当调用成功并返回完整 32 字节的整数 `1` 时，单项才算 `PASS`。两项都通过才能展示附标。
- 完整的零值表示拒绝。SDK 将其他异常的非空结果也归为 `INVALID`。空数据 `0x` 对应 `NOT_ACTIVE`，没有取得 RPC 结果对应 `RPC_ERROR`。后两项均不能证明签名被拒绝。
- 分开记录发行模式 `launchMode`、Registry 当前模式 `registryModeNow` 和原生复验 `mainnetNative`。旧币发行时和当前都走 EVM，也可以在主网原生接口可用后获得两个标识。测试网数据和模拟结果不计入主网附标。

## 5. 界面与更新

在对应地址旁使用[金色主标](assets/pq-signed.svg)或[紧凑图标](assets/pq-signed-mark.svg)。[原生附标](assets/native-verified.svg)只能与主标一起出现。提供可读标签和可点击的证据页，列明发行协议 PQ Launch V1、链、完整地址、发行区块、两种算法、核验结果与独立复验步骤。

用户切换链或地址时，先清空当前标识，再核验新对象。忽略旧请求迟到的结果。使用缓存时，至少按链、代币地址、发行协议及规则版本隔离，标明核验时间、设置到期条件。过期或读数冲突时，先撤下标识再复验。历史报告必须标注采样性质。

## 6. 参考实现与一致性测试

在可信环境中调用 [badge.mjs](badge.mjs) 提供的 `verifyBadge(chainId, ca, { rpc })`。接入方自行设置可信节点。内部辅助函数 `assess` 只处理当前进程内产生的报告，不能用来认证外部传入的 JSON。

输出始终包含 `standard`、`state` 和 `badges`。通过时额外返回标准化地址、协议、链 ID、发行区块、密钥版本、摘要、两种验签模式、SDK 版本、两项原生复验结果和复验链接。请另行记录本地核验时间。SDK 与 CLI 报告的字段结构不同，可直接使用 [check.mjs](check.mjs) 获得展示判定。

```sh
node --test test/verify.test.mjs standards/pq-signed/badge.test.mjs
node scripts/check.mjs
```

[测试用例](badge.test.mjs)使用根据[首笔税币发行](../../reports/first-launch.json)构造的样本和模拟 CAS20 数据检查标识规则。CAS20 模拟数据仅用于测试，不代表主网发行记录。可单独查看[税币的两份原始签名](../../testvectors/mainnet.json)和[复验说明](../../labs/pre-to-native/README.zh.md)。当前网络状态以实时核验为准。

未来任何改变展示资格的规则都要使用新的标准版本。本草案没有增加链上权限，也没有改动已发行的合约。
