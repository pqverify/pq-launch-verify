// Replays the signatures and proofs of the local lab samples. This does not
// certify their inclusion in any public chain or the safety of the test setup.
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {concatHex,keccak256,encodeAbiParameters,parseAbiParameters,hexToBytes,toHex,zeroAddress} from 'viem'
import {ml_dsa65 as ml} from '@noble/post-quantum/ml-dsa.js'
import {slh_dsa_sha2_128s as slh} from '@noble/post-quantum/slh-dsa.js'
import {groth16} from 'snarkjs'
import {poseidon2} from 'poseidon-lite'

const read = path => JSON.parse(readFileSync(new URL(path,import.meta.url),'utf8'))
const {verificationKey,chain,pool,domain,operations,token} = read('vectors.json')
const P = 21888242871839275222246405745257275088548364400416034343698204186575808495617n
const hash = (types, values) => keccak256(encodeAbiParameters(parseAbiParameters(types),values))
const leaves = [], spent = new Set()
const empty = [0n]
for(let i=0;i<20;i++) empty.push(poseidon2([empty[i],empty[i]]))
function root(){
  let level=leaves.slice()
  for(let depth=0;depth<20;depth++){
    const next=[]
    for(let j=0;j<level.length;j+=2) next.push(poseidon2([level[j],level[j+1]??empty[depth]]))
    level=next
  }
  return level[0]??empty[20]
}
const flags=process.argv.slice(2)
assert(flags.length===0||(flags.length===1&&['--chapel','--mainnet'].includes(flags[0])))
const id=process.argv.includes('--chapel')?97:process.argv.includes('--mainnet')?56:0
const endpoint=id===97?(process.env.CHAPEL_RPC_URL||'https://bsc-testnet-dataseed.bnbchain.org'):(process.env.BSC_RPC_URL||'https://bsc-dataseed.bnbchain.org')
async function rpc(method,params=[]){
  const r=await fetch(endpoint,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({id:1,jsonrpc:'2.0',method,params}),signal:AbortSignal.timeout(30000)})
  if(!r.ok) throw Error('Read-only RPC HTTP '+r.status)
  const v=await r.json()
  if(v.error||typeof v.result!=='string') throw Error('Missing RPC result')
  return v.result
}
async function test(){
  assert.equal(chain,56)
  assert.equal(token.toLowerCase(),'0x19fe6ad4389ec7053fce35d12cd2573148b07777')
  assert.equal(BigInt(domain),BigInt(hash('string,uint256,address,address',['PQ Inscription fork lab v0',56n,pool,token]))%P)
  let block=null
  if(id){
    assert.equal(Number(await rpc('eth_chainId')),id)
    block=await rpc('eth_blockNumber')
  }
  const report={source:'synthetic local BSC fork samples',replayChain:id||null,block:block?Number(block):null,operations:[]}
  async function checkNative(precompile,pk,msg,sig){
    const input=concatHex([pk,msg,sig])
    const out=await rpc('eth_call',[{to:toHex(precompile,{size:20}),data:input,gas:'0x4c4b40'},block])
    if(out==='0x') return 'EMPTY'
    if(out===toHex(1n,{size:32})) return 'PASS'
    if(out===toHex(0n,{size:32})) return 'REJECT'
    throw Error('Unexpected native response')
  }
  assert.equal(operations.length,6)
  const expectedNames=['wrap','split','credit1','credit2','exitA','exitB']
  let epoch=0n
  const expectedOps=[0,1,2,2,3,3]
  let ix=0
  for(const tx of operations){
    assert.equal(tx.op,expectedNames[ix])
    const a=tx.proof.a.map(BigInt), b=tx.proof.b.map(x=>x.map(BigInt)), c=tx.proof.c.map(BigInt)
    const s=tx.signals.map(BigInt),g=tx.auth,dest=tx.testDestination,hashes=tx.encryptedDataHashes
    assert.equal(s.length,10)
    assert(s[5]>=epoch)
    epoch=s[5]
    assert.equal(hashes.length,2)
    assert.deepEqual([g.pkM,g.pkS,g.sigM,g.sigS].map(x=>hexToBytes(x).length),[1952,32,3309,7856])
    assert.equal(Number(s[3]),expectedOps[ix++])
    assert.equal(s[4],root())
    assert.equal(s[9],BigInt(domain))
    assert.equal(s[6],BigInt(keccak256(concatHex([keccak256(g.pkS),keccak256(g.pkM)])))%P)
    if(s[3]===0n||s[3]===3n)assert.notEqual(dest,zeroAddress)
    if(s[3]===1n||s[3]===2n)assert.equal(dest,zeroAddress)
    const digest=hash('uint256,address,uint256[10],address,bytes32,bytes32',[56n,pool,s,dest,hashes[0],hashes[1]])
    const bad=toHex(BigInt(digest)^1n,{size:32})
    for(const [scheme,sig,pk] of [[ml,g.sigM,g.pkM],[slh,g.sigS,g.pkS]]){
      assert(scheme.verify(hexToBytes(sig),hexToBytes(digest),hexToBytes(pk)))
      assert(!scheme.verify(hexToBytes(sig),hexToBytes(bad),hexToBytes(pk)))
    }
    const pi={protocol:'groth16',curve:'bn128',pi_a:[...a,'1'],pi_b:[[b[0][1],b[0][0]],[b[1][1],b[1][0]],['1','0']],pi_c:[...c,'1']}
    assert(await groth16.verify(verificationKey,s,pi))
    if(s[3]===0n)assert.equal(s[0],0n)
    else{
      assert.notEqual(s[0],0n)
      assert(!spent.has(s[0]))
      spent.add(s[0])
    }
    const count=[1,2,1,0][Number(s[3])]
    for(let j=0;j<2;j++){
      if(j<count){
        assert(s[j+1]!==0n&&!leaves.includes(s[j+1]))
        assert.notEqual(hashes[j],keccak256('0x'))
        leaves.push(s[j+1])
      }else{
        assert.equal(s[j+1],0n)
        assert.equal(hashes[j],keccak256('0x'))
      }
    }
    const row={op:tx.op,digest,signatures:'2/2',groth16:'PASS',oneBitRejectedLocally:'2/2'}
    if(id){
      const args=[[0x71,g.pkM,g.sigM],[0x72,g.pkS,g.sigS]]
      for(const [pc,pk,sig] of args){
        const valid=await checkNative(pc,pk,digest,sig)
        const altered=await checkNative(pc,pk,bad,sig)
        row[toHex(pc)]={original:valid,oneBitChanged:altered}
        if(!((valid==='PASS'&&altered==='REJECT')||(valid==='EMPTY'&&altered==='EMPTY')))throw Error('Unexpected control result')
      }
    }
    report.operations.push(row)
  }
  for(const file of ['chapel.json','mainnet.json']){
    const previous=read(file)
    assert.equal(previous.operations.length,report.operations.length)
    for(let i=0;i<operations.length;i++){
      assert.equal(previous.operations[i].op,operations[i].op)
      assert.equal(previous.operations[i].digest,report.operations[i].digest)
    }
  }
  console.log(JSON.stringify(report,null,2))
}
try{await test();process.exit(0)}catch(e){console.error('Replay incomplete',e.name);process.exit(1)}
