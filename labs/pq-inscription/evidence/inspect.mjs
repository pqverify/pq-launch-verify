// Verify the published inventory at one BSC block. No keys, signing or transactions.
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { createPublicClient, http, parseAbi, zeroAddress, keccak256 } from 'viem'
import { bsc } from 'viem/chains'

const expected = JSON.parse(readFileSync(new URL('./coverage.json', import.meta.url), 'utf8'))
const launcher = '0x1125f4e46065fb260293ec8ac5e3d7ca25593283'
const blockNumber = 141839559n
const abi = parseAbi([
  'struct Record { bytes32 digest; uint64 deadline; uint32 keyVersion; address quote; uint64 blockNumber; uint8 mode; uint16 taxRate; address creator; uint96 firstBuy; }',
  'function tokenCount() view returns (uint256)',
  'function tokens(uint256 i) view returns (address)',
  'function record(address token) view returns (Record)',
  'function dividendContract() view returns (address)',
  'function dividendToken() view returns (address)',
  'function minimumShareBalance() view returns (uint256)',
  'function symbol() view returns (string)',
  'function decimals() view returns (uint8)'
])
const client = createPublicClient({
  chain: bsc,
  transport: http(process.env.BSC_RPC_URL || 'https://bsc-rpc.publicnode.com', { retryCount: 1, timeout: 35000 })
})
const call = (address, functionName, ...args) => ({ address, abi, functionName, args })
const batch = contracts => client.multicall({ contracts, blockNumber, allowFailure: false, batchSize: 3000 })

async function check() {
  assert.equal(await client.getChainId(), 56)
  const head = await client.getBlock({ blockNumber })
  assert.equal(head.hash, expected.hash)
  assert.equal(launcher, expected.launcher)
  assert.equal(expected.chain, 56)
  assert.equal(BigInt(expected.block), blockNumber)
  const code = await client.getCode({address: launcher, blockNumber})
  assert.equal(keccak256(code), '0xafe167d0c5e79880c4868a37de494e4e95138101749e21d784a61c1c997c1e45')
  const n = Number(await client.readContract({ ...call(launcher, 'tokenCount'), blockNumber }))
  assert.equal(n, expected.count)
  const tokens = await batch(Array.from({ length: n }, (_, i) => call(launcher, 'tokens', BigInt(i))))
  assert.equal(new Set(tokens).size, n)
  const records = await batch(tokens.map(t => call(launcher, 'record', t)))
  assert.equal(records.length, expected.records)
  assert(records.every(r => r.blockNumber > 0n && r.blockNumber <= blockNumber))
  const dividends = await batch(tokens.map(t => call(t, 'dividendContract')))
  assert(dividends.every(d => d !== zeroAddress))
  assert.equal(new Set(dividends).size, expected.dividendContracts)
  const payouts = await batch(dividends.map(d => call(d, 'dividendToken')))
  const min = await batch(dividends.map(d => call(d, 'minimumShareBalance')))
  const decimals = await batch(tokens.map(t => call(t, 'decimals')))
  const quotes = Array.from(new Set(records.map(r => r.quote)))
  assert.equal(quotes.length, expected.quotes.length)
  for (const quote of quotes) {
    const ids = records.flatMap((r, i) => r.quote === quote ? [i] : [])
    const [symbol] = quote === zeroAddress ? ['BNB'] : await batch([call(quote, 'symbol')])
    const payout = quote === zeroAddress ? '0xbb4cdb9cbd36b01bd1cbaebf2de08d9173bc095c' : quote.toLowerCase()
    const stats = {
      quote, symbol, tokens: ids.length,
      configuredExpectedPayout: ids.filter(i => payouts[i].toLowerCase() === payout).length,
      min10000: ids.filter(i => min[i] === 10000n * 10n ** 18n).length,
      decimals18: ids.filter(i => decimals[i] === 18).length,
      configuredPayouts: [...new Set(ids.map(i => payouts[i]))]
    }
    assert.deepEqual(stats, expected.quotes.find(x => x.quote === quote))
    console.log(symbol, ids.length)
  }
  console.log('Configuration snapshot matches', n, 'tokens. This does not test wrapping or redemption.')
}
check().catch(err => {
  console.error(err instanceof assert.AssertionError ? 'Snapshot mismatch.' : 'Read failed. Use a BSC RPC with historical state and Multicall support.')
  process.exitCode = 1
})
