# 合约代码复验

在 BSC 主网区块 **142049334**，脚本重编译了税币发射器、CAS20 发射器和 Registry，并核对两份 EVM 验签器。五份运行时代码均与链上字节一致。每笔发行使用其中一个发射器，共享其余三个合约。

在此前的主网区块 **141740800**，脚本比对了两份 EVM 验签器运行时代码，并从公开编译输入重建 Launcher 和 Registry。四份运行时代码均与当时链上读取到的字节一致。

| 对象 | 比对方法 |
| --- | --- |
| [SLH 验签器](../contracts/verifiers/glaux/) | 仓库运行时代码、清单 Keccak-256、链上代码三方对照 |
| [ML 验签器](../contracts/verifiers/ml-dsa-fv/) | 同上 |
| [Launcher](../contracts/src/Launcher.sol) | 编译源码，核对创建代码和构造参数，重建 2 个不可变量后逐字节比较 |
| [CAS20 Launcher](../contracts/src/Cas20Launcher.sol) | 编译并核对创建交易，按顺序重建 `registry`、`quoteAdmin`、`platformQuote` 三个不可变量 |
| [Registry](../contracts/src/PQRegistry.sol) | 同上，重建 4 个不可变量 |

## 复验命令

使用 Node.js 22，在干净副本的仓库根目录运行。安装依赖只用于重编译。仅读取链上数据，不使用钱包。

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm install --no-save --package-lock=false --ignore-scripts --no-audit --no-fund solc@0.8.26
node scripts/contracts.mjs
```

[复验脚本](../scripts/contracts.mjs)固定本次查询的区块。它会按协议清单定位部署交易和回执，使用 `solc 0.8.26` 编译 [Standard JSON](../contracts/standard-input/)，比较源码、元数据、ABI 和创建字节码。它从交易输入解码构造参数，再编码检查，结合已核对的两个验签器代码哈希，填入编译器标注的不可变量位置。最后比对完整运行时代码和清单代码哈希。构造参数不写入报告。

两份验签器仅比对仓库内的运行时代码、清单和链上字节。本次未从上游源码重新构建两份验签器。脚本不会部署合约，也不能代替安全审计。
