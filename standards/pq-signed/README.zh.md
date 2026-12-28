<p align="right"><a href="README.md">English</a> · <strong>简体中文</strong></p>

# PQ-Signed

[![PQ-Signed](assets/pq-signed.svg)](https://pqverify.xyz/verify?ca=0xce116a7e137bcc72f32f721a8004b7603a037777)

**两份后量子签名授权发行的，真是眼前这个地址的代币吗？**

PQ-Signed 是一套开放的代币发行验证标准。输入 BNB Smart Chain 上的代币合约地址，就能独立复核发行双签。钱包、区块浏览器和行情平台可以按同一套规则展示标识，让用户点开查看证据。

**公开草案 0.2** · PQ Launch V1 · BSC 主网 · [MIT 许可](../../LICENSE)

[复验首笔发行](https://pqverify.xyz/verify?ca=0xce116a7e137bcc72f32f721a8004b7603a037777) · [阅读标准](SPEC.zh.md) · [下载标识](assets/) · [查看参考实现](badge.mjs)

## 为什么要做

两个代币可以同名、同代码、用同一张头像，连标识图片也可以复制。持有人怎么判断两份签名究竟对应哪一次发行？

在 PQ Launch V1，平台用两把后量子密钥签署同一组发行条件，包括预期代币地址、底币和首购金额。[税币发射器](../../contracts/src/Launcher.sol#L70-L100) 还绑定税率，[CAS20 发射器](../../contracts/src/Cas20Launcher.sol#L83-L117) 还绑定最低到账、AntiFarmer 保护期、盐值和扩展数据。两份签名都通过后，发射器才会调用 Flap 创建代币。

草案 0.2 支持这两种发行。验证器根据发行记录确定签名域，并通过 `protocol` 返回。两种代币的标识含义相同。

PQ-Signed 让任何人都能复核这个过程。只需给出代币地址，验证器就会找到原始交易、重建签名消息，再用发行时登记的公钥分别验签。即使 PQ Launch 官网离线，也能在本地完成核验。

## 谁可以用

- **持有人**可以按合约地址查询，逐项核对标识背后的九项证据。
- **钱包和行情平台**可以在核验通过的地址旁展示标识，点击即可查看该地址的发行记录。
- **区块浏览器和索引服务**可以用自己的节点运行[参考实现](badge.mjs)，也可以按[公开规则](SPEC.zh.md)自行实现，无需申请 PQ Launch API 密钥。

## 标识代表什么

| 显示 | 需要的证据 |
| --- | --- |
| ![PQ-Signed](assets/pq-signed.svg) | 九项发行核验全部通过，包括针对同一份消息的 **ML-DSA-65** 和 **SLH-DSA-SHA2-128s** 双签。 |
| ![PQ-Signed](assets/pq-signed.svg) ![Native Verified](assets/native-verified.svg) | 两份原始签名还通过了 BSC 主网原生复验。绿色附标始终与金色主标一起显示。 |
| 无标识 | 查看详情，区分没有 V1 记录、证据不全、核验失败和结果冲突。 |

**同名代币可能各自通过核验，请核对完整地址。** 标识只证明发行授权，无法确认品牌归属、合约安全或后续转账安全。这份提案由 PQ Launch 维护，不代表 BNB Chain 官方认证。

## 试着复验一笔真实发行

[首笔公开样本](../../reports/first-launch.json)是 BSC 主网区块 **141740444** 发行的测试币。准备好 Git、Node.js 22 和可访问的 BSC 节点即可。仓库已包含验证器，无需安装项目依赖、连接钱包或支付 Gas。

```sh
git clone https://github.com/pqverify/pq-launch-verify.git
cd pq-launch-verify
node standards/pq-signed/check.mjs 0xce116a7e137bcc72f32f721a8004b7603a037777
```

命令会返回应展示的标识。根据[当时保存的记录](../../reports/first-launch.json)，这枚代币的判定结果包含以下关键字段。

```json
{
  "state": "SIGNED",
  "badges": ["PQ-Signed"],
  "launchBlock": "141740444",
  "launchMode": "EVM"
}
```

在同一目录再运行下方命令，即可查看九项核验详情。两条命令都会实时查询。如果默认节点无法读取历史区块或交易回执，可将环境变量 `BSC_RPC_URL` 设为能提供这些数据的可信节点地址。

```sh
node verify.mjs 0xce116a7e137bcc72f32f721a8004b7603a037777 --json
```

## Hooke 会带来什么变化？

**主网两个原生验签接口可用后，旧币无需等待 PQ Launch 完成切换即可原生复验。** 验证器只读调用这两个接口，复用发行时的公钥、消息和签名。持有人无需重新签名、迁移代币或支付 Gas。

[Chapel 演练](../../labs/pre-to-native/README.zh.md)中，测试 Registry 仍处于 EVM 模式时，两项原生复验都已通过。只有 BSC 主网的原生复验结果能点亮绿色附标。详见 [BNB Chain 验签接口文档](https://docs.bnbchain.org/post-quantum/phase-0/integration/)。

## 接入交易终端或代币列表

```js
import { verifyBadge } from './standards/pq-signed/badge.mjs'

const result = await verifyBadge(56, '0xce116a7e137bcc72f32f721a8004b7603a037777')
console.log(result.state, result.badges)
```

1. 按当前行的链 ID 和合约地址运行验证器。代币资料里自带的徽章或声明不能作为凭据。
2. 仅显示返回的标识。点击后打开这个地址的复验详情。列表空间有限时，可用[小图标](assets/pq-signed-mark.svg)并提供可读标签。
3. 每次刷新都用新结果替换旧结果。发行核验失败或无法确定时撤下标识。如果仅原生复验不可用，发行核验仍满足条件，就保留主标、隐藏附标。

参考实现可在本机或接入方自己的服务上运行，只使用仓库内的 SDK 和 BSC RPC。接入方可自行提供证据页，无需依赖 PQ Launch 官网。

[判定表与接入要求](SPEC.zh.md) · [离线一致性测试](badge.test.mjs) · [协议清单](../../protocols/bsc-mainnet/v1.json) · [隐私说明](../../docs/PRIVACY.md)

## 草案反馈

欢迎独立实现。反馈差异时，请注明链 ID、代币地址、验证器版本、发生差异的检查项和已知的观察区块。请勿提交钱包资料或私有 RPC 地址。
