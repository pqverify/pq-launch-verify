// Offline, synthetic SDK-shaped fixtures for display policy only. No live chain
// results are inferred from these tests. Production callers must use verifyBadge.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { CHECKS, OFFICIAL_MANIFEST, SDK_VERSION } from '../../dist/pq-verify.mjs';
import { assess, verifyBadge } from './badge.mjs';

const { issuance: cli } = JSON.parse(readFileSync(
  new URL('../../reports/first-launch.json', import.meta.url), 'utf8'
));
const ca = cli.token;
const casCa = '0xca52' + '0'.repeat(32) + '7777';
const zero = '0x' + '00'.repeat(20);
const emptyWord = '0x' + '00'.repeat(32);
const { contracts, cas20, protocolId } = OFFICIAL_MANIFEST;
const taxTerms = {
  name: 'Example', symbol: 'EX', meta: 'example', quoteToken: zero,
  firstBuy: '1000000000000000', deadline: '1798352021', keyVersion: cli.keyVersion, taxRate: 100
};
const casTerms = {
  ...taxTerms, taxRate: 0, deadline: '1800000000', minOut: '1500000000000000000',
  antiFarmerDays: 30, salt: '0x' + '11'.repeat(32), extensionID: emptyWord, extensionData: '0x'
};

test('both specifications pin the shipped V1 manifest and its exact addresses', () => {
  const bytes = readFileSync(new URL('../../protocols/bsc-mainnet/v1.json', import.meta.url));
  const digest = createHash('sha256').update(bytes).digest('hex');
  assert.deepEqual(OFFICIAL_MANIFEST, JSON.parse(bytes));
  for (const file of ['SPEC.md', 'SPEC.zh.md']) {
    const body = readFileSync(new URL('./' + file, import.meta.url), 'utf8');
    for (const expected of [digest, SDK_VERSION, protocolId, contracts.launcher.address,
      contracts.launcher.deployBlock, cas20.protocolId, cas20.launcher.address, cas20.launcher.deployBlock,
      contracts.registry.address])
      assert.ok(body.includes(expected));
    for (const [id] of CHECKS) assert.ok(body.includes(id));
  }
});
const pair = (ml, slh) => ({ mlDsa65: ml, slhDsaSha2_128s: slh });
const checksFor = launcher => CHECKS.map(([id]) => ({
  id, status: cli.checks[id], detail: id === 'official_launcher' ? launcher.address : undefined
}));
function fixture(overrides = {}) {
  return {
    sdkVersion: SDK_VERSION, manifest: 'official', rpcChainId: cli.chainId,
    protocol: { id: cli.protocol, version: 1 }, token: ca, verdict: cli.verdict, error: null,
    launchMode: 'tax', signed: taxTerms, checks: checksFor(contracts.launcher),
    mode: cli.launchMode, registryMode: cli.registryModeNow, keyVersion: cli.keyVersion,
    launch: { block: cli.launchBlock }, digest: cli.digest,
    onchainEvm: { ...cli.evmReplay }, native: { ...cli.mainnetNative }, ...overrides
  };
}
function casFixture(overrides = {}) {
  return fixture({
    launchMode: 'cas20', protocol: { id: cas20.protocolId, version: 1 }, token: casCa,
    launch: { block: String(cas20.launcher.deployBlock + 1) }, signed: casTerms,
    digest: '0x' + 'ab'.repeat(32), checks: checksFor(cas20.launcher), ...overrides
  });
}
const decide = changes => assess(56, ca, fixture(changes));
const casDecide = changes => assess(56, casCa, casFixture(changes));
function hidden(result, state = 'UNVERIFIABLE') {
  assert.equal(result.state, state);
  assert.deepEqual(result.badges, []);
}

test('the first-launch fixture produces only the issuance badge', () => {
  const r = assess(56, '0x' + ca.slice(2).toUpperCase(), fixture());
  assert.equal(CHECKS.length, 9);
  assert.equal(r.state, 'SIGNED');
  assert.equal(r.standard, '0.2-draft');
  assert.equal(r.protocol, 'PQFlap.Launcher.v1');
  assert.equal(r.sdkVersion, SDK_VERSION);
  assert.deepEqual(r.badges, ['PQ-Signed']);
  assert.equal(r.token, ca);
  assert.equal(r.verifyUrl, 'https://pqverify.xyz/verify?ca=' + ca);
  assert.equal(r.digest, cli.digest);
});

test('synthetic CAS20 results retain their own signing domain in both verification modes', () => {
  const r = casDecide();
  assert.equal(r.state, 'SIGNED');
  assert.equal(r.protocol, 'PQFlap.Cas20.v1');
  assert.equal(r.token, casCa);
  assert.equal(r.launchMode, 'EVM');
  assert.equal(casDecide({ mode: 'NATIVE', registryMode: 'NATIVE', native: pair('PASS', 'PASS') }).state, 'SIGNED_NATIVE');
  for (const fields of [
    { firstBuy: '0', minOut: '0', antiFarmerDays: 0 }, { antiFarmerDays: 365 },
    { quoteToken: '0x19fe6ad4389ec7053fce35d12cd2573148b07777', extensionID: '0x' + '44'.repeat(32), extensionData: '0x1234' }
  ]) assert.equal(casDecide({ signed: { ...casTerms, ...fields } }).state, 'SIGNED');
});

test('mode, domain, launcher, deployment block and signed terms must agree', () => {
  for (const [evaluate, other, launcher] of [
    [decide, casFixture(), contracts.launcher], [casDecide, fixture(), cas20.launcher]
  ]) {
    for (const fields of [
      { launchMode: null }, { launchMode: other.launchMode }, { protocol: other.protocol },
      { checks: other.checks }, { launch: { block: String(launcher.deployBlock - 1) } },
      { signed: null }, { signed: other.signed }, { sdkVersion: '1.0.0' }
    ]) hidden(evaluate(fields));
  }
  hidden(decide({ signed: { ...taxTerms, taxRate: 50 } }));
});

test('incomplete or inconsistent CAS20 terms never earn a mark', () => {
  for (const fields of [
    { taxRate: 100 }, { antiFarmerDays: -1 }, { antiFarmerDays: 366 }, { antiFarmerDays: '30' },
    { firstBuy: '0' }, { minOut: '0' }, { firstBuy: '-1' }, { minOut: undefined },
    { firstBuy: String(1n << 96n) }, { minOut: String(1n << 128n) }, { salt: undefined },
    { quoteToken: '0x1234' }, { extensionID: null }, { extensionData: '0x1' },
    { extensionID: casTerms.salt }, { extensionData: '0x11' }, { deadline: '0' }, { keyVersion: -1 },
    { extensionID: casTerms.salt, extensionData: '0x11' },
    { quoteToken: '0x19Fe6ad4389eC7053fCE35D12Cd2573148b07777' }
  ]) hidden(casDecide({ signed: { ...casTerms, ...fields } }));
  hidden(casDecide({ native: pair('INVALID', 'PASS') }), 'CONFLICT');
  hidden(casDecide({ error: 'incomplete read' }));
});

test('every one of the nine unique checks is required even if the verdict says VERIFIED', () => {
  for (const [evaluate, checks] of [[decide, fixture().checks], [casDecide, casFixture().checks]]) {
    for (const [i, check] of checks.entries()) {
      hidden(evaluate({ checks: checks.filter((_, j) => j !== i) }));
      for (const status of ['fail', 'unknown', null]) {
        hidden(evaluate({ checks: checks.with(i, { ...check, status }) }));
      }
      hidden(evaluate({ checks: checks.with(i, checks[(i + 1) % checks.length]) }));
    }
    assert.equal(evaluate({ checks: checks.reverse() }).state, 'SIGNED');
  }
});

test('a matching name or symbol cannot transfer a badge to another address', () => {
  const other = '0x' + '1'.repeat(40);
  const signed = { name: 'Example', symbol: 'EX' };
  hidden(assess(56, other, fixture({ signed })));
  hidden(assess(56, ca, fixture({ token: other, signed })));
});

test('chain, manifest, protocol and SDK must match this profile', () => {
  hidden(assess(97, ca, fixture()), 'OUT_OF_SCOPE');
  hidden(assess(56, '0x', fixture()), 'OUT_OF_SCOPE');
  for (const changes of [
    { rpcChainId: 97 }, { manifest: 'custom' }, { protocol: { id: cli.protocol, version: 2 } },
    { protocol: { id: 'other', version: 1 } }, { sdkVersion: '0.0.0' }
  ]) hidden(decide(changes));
});

test('nulls, incomplete results and a direct CLI export do not qualify', () => {
  for (const r of [null, undefined, {}, cli, { issuance: cli }]) hidden(assess(56, ca, r));
  for (const changes of [
    { checks: null }, { native: null }, { native: {} }, { onchainEvm: {} }, { launch: null },
    { launch: { block: '0' } }, { keyVersion: null }, { digest: '0x' }, { mode: null },
    { registryMode: null }, { mode: 'NATIVE', registryMode: 'EVM' }
  ]) hidden(decide(changes));
});

test('a missing V1 record requires a successful bytecode check', () => {
  const checks = CHECKS.map(([id]) => ({
    id, status: id === 'bytecode' ? 'pass' : id === 'official_launcher' ? 'fail' : 'unknown'
  }));
  hidden(decide({ verdict: 'NOT_OFFICIAL', launchMode: null, checks }), 'NO_V1_RECORD');
  hidden(decide({ verdict: 'NOT_OFFICIAL', error: 'offline', checks }));
  hidden(decide({ verdict: 'NOT_OFFICIAL', checks: checks.filter(x => x.id !== 'bytecode') }));
  hidden(decide({ verdict: 'NOT_OFFICIAL', checks: [{ id: 'bytecode', status: 'fail' }] }));
});

test('failed provenance and unavailable evidence never display a badge', async () => {
  hidden(decide({ verdict: 'FAILED' }), 'FAILED');
  hidden(decide({ verdict: 'UNVERIFIABLE', error: 'offline' }));
  hidden(decide({ error: 'incomplete read' }));
  // An invalid endpoint fails locally, before any network request.
  hidden(await verifyBadge(56, ca, { rpc: 'invalid-url' }));
});

test('native verification can pass before the Registry switches', () => {
  for (const [mode, registryMode] of [['EVM', 'EVM'], ['EVM', 'NATIVE'], ['NATIVE', 'NATIVE']]) {
    const r = decide({ mode, registryMode, native: pair('PASS', 'PASS') });
    assert.equal(r.state, 'SIGNED_NATIVE');
    assert.deepEqual(r.badges, ['PQ-Signed', 'Native Verified']);
    assert.equal(r.launchMode, mode);
    assert.equal(r.registryModeNow, registryMode);
  }
});

test('unavailable native answers or missing optional EVM replay do not undo issuance checks', () => {
  for (const native of [pair('PASS', 'RPC_ERROR'), pair('NOT_ACTIVE', 'PASS'),
    pair('NOT_ACTIVE', 'NOT_ACTIVE'), pair('RPC_ERROR', 'RPC_ERROR')]) {
    const r = decide({ native, onchainEvm: null });
    assert.equal(r.state, 'SIGNED');
    assert.deepEqual(r.badges, ['PQ-Signed']);
  }
  assert.equal(decide({ mode: 'NATIVE', registryMode: 'NATIVE', native: pair('RPC_ERROR', 'PASS') }).state, 'SIGNED');
});

test('explicit disagreement suppresses both badges, even with a positive summary', () => {
  for (const native of [pair('INVALID', 'PASS'), pair('PASS', 'INVALID')]) {
    hidden(decide({ native }), 'CONFLICT');
    hidden(decide({ native, verdict: 'FAILED' }), 'FAILED');
  }
  for (const onchainEvm of [pair(true, false), pair(false, true)]) {
    hidden(decide({ onchainEvm, native: pair('PASS', 'PASS') }), 'CONFLICT');
  }
});
