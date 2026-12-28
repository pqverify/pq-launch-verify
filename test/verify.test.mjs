import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { cas20Digest, verifySignatures, nativeVerify, OFFICIAL_MANIFEST as protocol, SDK_VERSION } from '../dist/pq-verify.mjs';
import { vector, inputs, load, sha256, flip, ONE, ZERO, decode } from '../lib/cases.mjs';
import { publicReport, textReport, endpoint } from '../lib/public.mjs';
const {digest,signatures:s,token} = vector;
const report = load('reports/first-launch.json');
const cases = inputs();
const pair = (mlDsa65,slhDsaSha2_128s) => ({mlDsa65,slhDsaSha2_128s});

test('SDK bundle, worker and embedded protocol match the release files',()=>{
  const info = load('dist/build.json');
  assert.equal(info.version, SDK_VERSION);
  assert.deepEqual(protocol,load('protocols/bsc-mainnet/v1.json'));
  for (const name of ['pq-verify.mjs','worker.mjs']) {
    const bytes = readFileSync(new URL('../dist/'+name,import.meta.url));
    assert.equal(createHash('sha256').update(bytes).digest('hex'),info.sha256[name]);
  }
});
test('CAS20 digest matches the mainnet launcher for a synthetic request',()=>{
  // Read-only digestOf(request, creator) at BSC block 142049452. No token was issued.
  const request = {
    token:'0xca52'+'00'.repeat(16)+'7777', name:'CAS20 example', symbol:'DEMO', meta:'demo-metadata',
    salt:'0x'+'11'.repeat(32), quoteToken:'0x19fe6ad4389ec7053fce35d12cd2573148b07777',
    firstBuy:10n**18n, minOut:1234n*10n**18n, antiFarmerDays:30, deadline:2000000000n,
    keyVersion:0, extensionID:'0x'+'22'.repeat(32), extensionData:'0x1234'
  };
  const {slhKeyHash,mlKeyHash} = protocol.launchKeys.find(k=>k.version===0);
  const creator='0x'+'00'.repeat(18)+'dead';
  const launcher=protocol.cas20.launcher.address;
  const params={...request,chainId:56n,launcher,creator,slhKeyHash,mlKeyHash};
  const expected='0x832dbb73c4e3eb861bb8843d4849065bdd604b99a7cf0c4f3cfdb348744cc1c5';
  assert.equal(cas20Digest(params),expected);
  for (const update of [{minOut:1n},{antiFarmerDays:0},{salt:'0x'+'00'.repeat(32)},
    {extensionID:'0x'+'00'.repeat(32)},{extensionData:'0x1235'},{launcher:protocol.contracts.launcher.address}]) {
    assert.notEqual(cas20Digest({...params,...update}),expected);
  }
});
test('public vector sizes, CA and digest',()=>{
  assert.deepEqual(Object.keys(vector).sort(),['digest','signatures','token']);
  assert.equal(report.issuance.token,token);
  assert.equal(report.issuance.digest,digest);
  assert.deepEqual([s.pkM,s.sigM,s.pkS,s.sigS,digest].map(x=>(x.length-2)/2),[1952,3309,32,7856,32]);
});
test('original pair and independent single-bit controls',()=>{
  assert.deepEqual(verifySignatures(digest,s),pair(true,true));
  assert.deepEqual(verifySignatures(digest,{...s,sigM:flip(s.sigM)}),pair(false,true));
  assert.deepEqual(verifySignatures(digest,{...s,sigS:flip(s.sigS)}),pair(true,false));
  assert.deepEqual(verifySignatures(flip(digest,31),s),pair(false,false));
});
test('recreate the two verifier inputs and their parent in the issuance trace',()=>{
  assert.deepEqual(report.traceReturnOrder.map(r=>r.call),['STATICCALL','STATICCALL','STATICCALL','CALL']);
  [3,0,6].forEach((n,j)=>{
    const trace = report.traceReturnOrder[j], tx = cases.evm[n].tx;
    assert.equal(sha256(tx.data),trace.inputSHA256);
    assert.equal(tx.to,trace.to);
    assert.equal(trace.output,ONE);
  });
  const portal = report.traceReturnOrder[3];
  assert.equal(portal.to,protocol.flap.portal.toLowerCase());
  assert.equal(portal.output,'0x'+'0'.repeat(24)+token.slice(2));
});
test('all archived inputs and raw responses are consistent with the published vector',()=>{
  assert.deepEqual(Object.keys(report.samples),['bscEvm','chapelNative','bscNative','chapelRepeat']);
  for (const [key,sample] of Object.entries(report.samples)) {
    const calls = key === 'bscEvm' ? cases.evm : cases.native;
    assert.equal(sample.results.length,calls.length);
    assert.equal(sample.chainId,key.startsWith('bsc') ? 56 : 97);
    calls.forEach(({name,tx},i)=>{
      const r=sample.results[i];
      assert.equal(r.name,name);
      assert.equal(r.to,tx.to);
      assert.equal(r.inputSHA256,sha256(tx.data));
      assert.equal(r.output,key==='bscNative' ? '0x' : name.endsWith('.original') ? ONE : ZERO);
    });
  }
});
test('only one exact 32-byte word with value 1 can pass',async t=>{
  t.mock.method(globalThis,'fetch');
  for (const [result,expected,status] of [[ONE,'PASS','PASS'],[ZERO,'INVALID','REJECT'],['0x','NOT_ACTIVE','EMPTY'],
    ['0x01','INVALID','UNEXPECTED'],[ONE+'00','INVALID','UNEXPECTED'],[undefined,'RPC_ERROR','UNEXPECTED']]) {
    globalThis.fetch.mock.mockImplementation(async()=>({json:async()=>({result})}));
    assert.equal(await nativeVerify('unused','unused',s.pkM,digest,s.sigM),expected);
    assert.equal(decode(result),status);
  }
});
test('public CLI selects the issuance domain independently of the verification mode',()=>{
  for (const [launchMode,id] of [['tax','PQFlap.Launcher.v1'],['cas20','PQFlap.Cas20.v1']]) {
    for (const mode of ['EVM','NATIVE']) {
      const sdk = {token, manifest:'official', rpcChainId:56, verdict:'VERIFIED', mode, launchMode,
        protocol:{id,version:1}, checks:Object.entries(report.issuance.checks).map(([id,status])=>({id,status}))};
      const result = publicReport(sdk,token);
      assert.equal(result.verdict,'VERIFIED');
      assert.equal(result.protocol,id);
      assert.equal(result.launchMode,mode);
      assert.ok(textReport(result).split('\n').some(line=>line.startsWith('Protocol ') && line.endsWith(id)));
    }
  }
});
test('public CLI never assigns a default domain for missing or inconsistent records',()=>{
  const sdk = {token, manifest:'official', rpcChainId:56, verdict:'VERIFIED', launchMode:'cas20',
    protocol:{id:'PQFlap.Launcher.v1',version:1}, checks:[]};
  for (const patch of [{},{launchMode:'tax',protocol:{id:'PQFlap.Cas20.v1',version:1}},
    {protocol:{id:'SENSITIVE-DO-NOT-PRINT',version:1}},{protocol:{id:'PQFlap.Cas20.v1',version:2}},
    {launchMode:null},{protocol:null}]) {
    const r=publicReport({...sdk,...patch},token);
    assert.equal(r.protocol,null);
    assert.equal(r.verdict,'UNVERIFIABLE');
    assert.doesNotMatch(JSON.stringify(r)+textReport(r),/SENSITIVE-DO-NOT-PRINT/);
  }
  for (const verdict of ['NOT_OFFICIAL','UNVERIFIABLE','FAILED']) {
    const r=publicReport({...sdk,launchMode:null,verdict},token);
    assert.equal(r.protocol,null);
    assert.equal(r.verdict,verdict);
  }
});
test('public CLI reports drop free text, nested values and future fields',()=>{
  const marker = 'SENSITIVE-DO-NOT-PRINT';
  const r = publicReport({token,manifest:'official',extra:marker,launch:{block:'1',creator:marker,transaction:marker},
    protocol:{id:'PQFlap.Cas20.v1',version:1,name:marker},launchMode:'cas20',
    signed:{firstBuy:marker,minOut:marker,extensionID:marker,extensionData:marker},verdict:'VERIFIED',error:marker,signatures:s,checks:[{id:'bytecode',status:marker,detail:marker}],
    native:{mlDsa65:marker},onchainEvm:{slhDsaSha2_128s:marker}},token);
  assert.equal(JSON.stringify(r).includes(marker),false);
  assert.equal(textReport(r).includes(marker),false);
  assert.equal(JSON.stringify(r).includes(s.sigM),false);
  assert.equal('signed' in r,false);
  assert.throws(()=>endpoint('http://example.invalid/'));
});
test('bad input rejected before any network call, never echoed',()=>{
  const r=spawnSync(process.execPath,[fileURLToPath(new URL('../verify.mjs',import.meta.url)),'SENSITIVE-DO-NOT-PRINT'],{encoding:'utf8'});
  assert.equal(r.status,4);
  assert.doesNotMatch(r.stdout+r.stderr,/SENSITIVE-DO-NOT-PRINT/);
});

test('first token and both public vectors',()=>{
  const sample=load('testvectors/offline-vector.json');
  assert.equal(createHash('sha256').update(sample.message).digest('hex'),sample.digest.slice(2));
  assert.deepEqual(verifySignatures(sample.digest,sample.signatures),pair(true,true));
  assert.equal(report.firstToken.token,token);
  assert.equal(report.firstToken.index,0);
  assert.ok(report.firstToken.countAtObservation>=1);
  assert.equal(report.issuance.launchMode,'EVM');
  assert.ok(report.firstToken.observedBlock >= Number(report.issuance.launchBlock));
  assert.ok(protocol.contracts.launcher.deployBlock <= Number(report.issuance.launchBlock));
  assert.equal(report.issuance.verdict,'VERIFIED');
  assert.equal(Object.values(report.issuance.checks).filter(x=>x==='pass').length,9);
});
