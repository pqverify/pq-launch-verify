// Optional. Use a disposable checkout with solc 0.8.26 and the locked viem dependency.
import { readFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { OFFICIAL_MANIFEST as m, DEFAULT_RPC } from '../dist/pq-verify.mjs';
import { endpoint } from '../lib/public.mjs';
const read = f => readFileSync(new URL('../contracts/' + f,import.meta.url),'utf8');
const requireMatch = (ok,label) => { if (!ok) throw new Error(label); };
let id=0;
async function rpc(method,params=[]) {
  const request = {jsonrpc:'2.0',id:++id,method,params};
  const r = await fetch(endpoint(process.env.BSC_RPC_URL || DEFAULT_RPC),{
    method:'POST',headers:{'content-type':'application/json'},redirect:'error',
    body:JSON.stringify(request),signal:AbortSignal.timeout(30000)
  });
  const reply = await r.json();
  if (!r.ok || reply.id!==request.id || reply.error || reply.result==null) throw Error('RPC unavailable');
  return reply.result;
}

let stage='loading solc 0.8.26 and viem';
try {
  const {default:solc}=await import('solc');
  const {keccak256,decodeAbiParameters,encodeAbiParameters}=await import('viem');
  requireMatch(solc.version().split('.Emscripten')[0]===m.source.solc,'compiler version');
  stage='reading BSC mainnet';
  requireMatch(Number(await rpc('eth_chainId'))===m.chainId,'chain');
  const block=await rpc('eth_getBlockByNumber',['latest',false]);
  console.log('BSC runtime comparison at block',Number(block.number));
  for(const [key,dir] of [['slhVerifier','glaux'],['mlVerifier','ml-dsa-fv']]) {
    stage=key;
    const v=m.contracts[key];
    const runtime='0x'+read('verifiers/'+dir+'/runtime.hex').trim().replace(/^0x/,'').toLowerCase();
    requireMatch(keccak256(runtime)===v.codeHash,'verifier hash');
    requireMatch(await rpc('eth_getCode',[v.address,block.number])===runtime,'verifier code');
    console.log(key,'MATCH');
  }
  for (const [name,key] of [['PQLauncher','launcher'],['PQRegistry','registry'],['PQCas20Launcher','cas20']]) {
    stage=name+' compilation';
    const manifest=key==='cas20' ? m.cas20.launcher : m.contracts[key];
    const src=JSON.parse(read('standard-input/'+name+'.json'));
    for(const [file,{content}] of Object.entries(src.sources)) {
      if(file.startsWith('@openzeppelin-')) continue;
      requireMatch(read('src/'+file.replace(/^contracts\//,''))===content,'source');
    }
    const target=JSON.parse(read('metadata/'+name+'.json'));
    const file=Object.keys(target.settings.compilationTarget)[0];
    const c=JSON.parse(solc.compile(JSON.stringify(src))).contracts[file][name];
    requireMatch(isDeepStrictEqual(JSON.parse(c.metadata),target),'metadata');
    requireMatch(isDeepStrictEqual(c.abi,JSON.parse(read('abi/'+name+'.json'))),'ABI');
    stage=name+' deployment comparison';
    const tx=await rpc('eth_getTransactionByHash',[manifest.deployTransaction]);
    const receipt=await rpc('eth_getTransactionReceipt',[manifest.deployTransaction]);
    const prefix='0x'+c.evm.bytecode.object;
    requireMatch(tx.to===null && tx.input.startsWith(prefix) && receipt.status==='0x1' &&
      receipt.contractAddress?.toLowerCase()===manifest.address && Number(receipt.blockNumber)===manifest.deployBlock,'creation');
    const argHex='0x'+tx.input.slice(prefix.length);
    const params=c.abi.find(x=>x.type==='constructor').inputs;
    const args=decodeAbiParameters(params,argHex);
    requireMatch(encodeAbiParameters(params,args)===argHex,'constructor');
    // solc 0.8.26 IDs in declaration order. Reconstruct every immutable from constructor arguments
    // and the separately checked verifier hashes. Never take replacements from the target bytecode.
    if(key!=='registry') requireMatch(args[0].toLowerCase()===m.contracts.registry.address,'registry');
    const immutables=key==='cas20' ? [args[0],args[1],args[2]] :
      key==='launcher' ? [args[0],args[1]] :
      [args[0],args[1],m.contracts.slhVerifier.codeHash,m.contracts.mlVerifier.codeHash];
    const deployed=c.evm.deployedBytecode;
    const code=Buffer.from(deployed.object,'hex');
    const refs=Object.values(deployed.immutableReferences);
    requireMatch(refs.length===immutables.length,'immutable count');
    refs.forEach((offsets,i)=>{
      const value=Buffer.from(immutables[i].slice(2).padStart(64,'0'),'hex');
      for (const {start,length} of offsets) {
        requireMatch(value.length===length && start+length<=code.length,'immutable position');
        value.copy(code,start);
      }
    });
    stage=name+' runtime comparison';
    const runtime='0x'+code.toString('hex');
    requireMatch(keccak256(runtime)===manifest.codeHash,'runtime hash');
    requireMatch(runtime===await rpc('eth_getCode',[manifest.address,block.number]),'runtime');
    console.log(name,'MATCH');
  }
  stage='confirming comparison block';
  requireMatch((await rpc('eth_getBlockByNumber',[block.number,false])).hash===block.hash,'block changed');
} catch {
  console.error('UNCONFIRMED during '+stage+'. Check dependencies, RPC availability and source consistency.');
  process.exitCode=1;
}
