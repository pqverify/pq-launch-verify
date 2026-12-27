// Public sample checks. The Rust verifier checks the STARKs separately.
// All numbers used for settlement are integers. No RPC requests or wallet access.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { encodeAbiParameters, hexToBytes, keccak256, parseAbiParameters, zeroAddress } from 'viem'
import { ml_dsa65 as ml } from '@noble/post-quantum/ml-dsa.js'
import { slh_dsa_sha2_128s as slh } from '@noble/post-quantum/slh-dsa.js'

const read = name => JSON.parse(readFileSync(new URL(name, import.meta.url), 'utf8'))
const v = read('vectors.json')
const m = read('measurements.json')
const args = process.argv.slice(2)
assert(args.length === 0 || (args.length === 1 && ['--all', '--emit'].includes(args[0])))
const abiHash = (types, values) => keccak256(encodeAbiParameters(parseAbiParameters(types), values))
const pack = (w, at) => w.slice(at, at + 4).reduce((a, b) => (a << 64n) | b, 0n)
const P = 21888242871839275222246405745257275088548364400416034343698204186575808495617n
assert.equal(v.chainId, 56)
assert.equal(v.block, 141836319)
assert.equal(v.token.toLowerCase(), '0x19fe6ad4389ec7053fce35d12cd2573148b07777')
assert.equal(v.dividend.toLowerCase(), '0x4c206deca36afd9456e9a76b54882a31de6ef3c1')
for (const k of ['block', 'blockHash', 'token', 'dividend']) assert.equal(v[k], m[k])
const domain = BigInt(abiHash('string,uint256,address,address,address',
  ['STARK full note fork 1', 56n, v.pool, v.token, v.verifier]))
assert.equal(domain, BigInt(v.domain))
const names = ['wrap', 'split', 'credit1', 'credit2', 'exitA', 'exitB']
const spent = new Set()
const lines = []
let root = [11975758446068976847n, 12497531865133982470n, 13045766679523654347n, 15720269505037415586n]
let index = 0n
assert.equal(v.operations.length, 6)
assert.equal(v.batches.length, 2)
for (const [i, r] of v.operations.entries()) {
  const w = r.words.map(BigInt)
  const op = [0, 1, 2, 2, 3, 3][i]
  const { pkS, pkM, sigS, sigM } = r.signatures
  assert.equal(r.label, names[i])
  assert.equal(w.length, 80)
  assert(w.every(x => x >= 0n && x < 0xffffffff00000001n))
  assert.equal(w[0], BigInt(op))
  assert.deepEqual(w.slice(7, 11), [0, 1, 2, 3].map(x => BigInt(x === op)))
  assert.deepEqual(w.slice(11, 15), root)
  root = w.slice(19, 23)
  assert.equal(w[23], BigInt(i))
  const nf = pack(w, 24)
  assert(nf && !spent.has(nf))
  if (op !== 0) spent.add(nf)
  assert.equal(pack(w, 1), BigInt(abiHash('bytes32,bytes32', [keccak256(pkS), keccak256(pkM)])) % P)
  assert.equal(r.dest === zeroAddress, op === 1 || op === 2)
  assert.equal(w[46], op === 0 ? 1000000n : 0n)
  assert.equal(w[47], [0n, 0n, 0n, 0n, 700000n, 300000n][i])
  if (op === 2) {
    index += BigInt(v.batches[i - 2].credited) / 1000000n
    assert.equal(v.batches[i - 2].duplicateAmount, 0)
  }
  assert.equal(w[5], index)
  assert.equal(w[6], w[47] * index)
  if (op === 3) assert.equal(w[6], BigInt(i === 4 ? v.payout.paidA : v.payout.paidB))
  assert.equal(r.envelopeHashes.length, 2)
  for (let j = 0; j < 2; j++) {
    const present = j === 0 ? op !== 3 : op === 1
    assert.equal(pack(w, 32 + j * 4) !== 0n, present)
    assert.equal(r.envelopeHashes[j] !== keccak256('0x'), present)
  }
  const message = dest => hexToBytes(abiHash('uint256,uint256[80],address,bytes32,bytes32',
    [domain, w, dest, ...r.envelopeHashes]))
  const digest = message(r.dest)
  const altered = digest.slice()
  altered[0] ^= 1
  for (const [scheme, signature, key] of [[ml, sigM, pkM], [slh, sigS, pkS]]) {
    const ok = msg => scheme.verify(hexToBytes(signature), msg, hexToBytes(key))
    assert(ok(digest))
    assert(!ok(altered))
    if (op === 3) assert(!ok(message(v.operations[i === 4 ? 5 : 4].dest)))
  }
  assert.match(r.proof, /^0x[0-9a-f]+$/)
  assert.equal(r.proof.length, 2 + r.proofBytes * 2)
  lines.push([...r.words, r.proof.slice(2)].join(' '))
}
assert.equal(BigInt(v.payout.received), v.batches.reduce((s, b) => s + BigInt(b.credited), 0n))
assert.deepEqual(v.payout, m['batch-20Wei'].stark)
for (const kind of ['batch-20Wei', 'manual-1Wei']) {
  const { stark, groth16 } = m[kind]
  assert.deepEqual(stark, groth16)
  assert.equal(BigInt(stark.received), BigInt(stark.paidA) + BigInt(stark.paidB) + BigInt(stark.residue))
}

// Independent allocation from the five reported receipts. Each weight is in whole tokens.
const weights = [[100,0,0], [70,30,0], [70,30,50], [0,30,50], [0,0,50]]
const totals = { A: 0n, B: 0n, C: 0n, dust: 0n, sum: 0n }
let cumulative = 0n
assert.equal(m.fiveRounds.receipts.length, weights.length)
for (const [i, r] of m.fiveRounds.receipts.entries()) {
  const balances = weights[i].map(x => BigInt(x) * 10000n)
  const total = balances.reduce((a, b) => a + b)
  const received = BigInt(r.amount)
  const unit = received / total
  cumulative += unit
  assert.equal(r.round, i + 1)
  assert.equal(total, BigInt(r.total))
  assert.equal(cumulative, BigInt(r.index))
  for (const [j, holder] of ['A', 'B', 'C'].entries()) totals[holder] += balances[j] * unit
  totals.sum += received
  totals.dust += received % total
}
for (const [k, value] of Object.entries(totals)) {
  assert.equal(value, BigInt(m.fiveRounds.starkWei[k]))
  assert.equal(value, BigInt(m.fiveRounds.groth16Wei[k]))
}
assert.equal(totals.A + totals.B + totals.C + totals.dust, totals.sum)
assert.deepEqual(m.batch20.stark.map(r => r.label), names)
assert.deepEqual(m.batch20.groth16.map(r => r.op), names)
console.error('PASS  12 signatures, 12 modified digests rejected, both payout addresses bound')
console.error('PASS  6 linked operations, 3 settlement comparisons, 5-round remainder', String(totals.dust), 'wei')
for (const k of ['groth16', 'stark']) {
  const medians = ['wrap', 'split', 'credit', 'exit'].map(label => {
    const times = m[k + 'ProverMs'][label]
    assert.equal(times.length, 5)
    return times.toSorted((a, b) => a - b)[2]
  })
  console.error(k, 'median proof ms', medians.join(' / '), '   gas', m.batch20[k].map(r => r.gas).join(' / '))
}
const input = lines.join('\n') + '\n'
if (args[0] === '--emit') {
  process.stdout.write(input)
} else if (args[0] === '--all') {
  const result = spawnSync('cargo', ['run', '--release', '--locked', '--offline', '--manifest-path', 'verifier/Cargo.toml'],
    { cwd: fileURLToPath(new URL('.', import.meta.url)), input, stdio: ['pipe', 'inherit', 'inherit'] })
  if (result.error) throw result.error
  assert.equal(result.status, 0, 'STARK replay failed')
} else {
  console.error('STARK proofs not checked in this mode. See README for --all.')
}
