// PQ-Signed draft 0.1 · BSC / PQ Launch V1. No access to signing keys.
// Use verifyBadge() on a trusted host. The policy below cannot authenticate a JSON report.
import { verify, DEFAULT_RPC, OFFICIAL_MANIFEST, SDK_VERSION } from '../../dist/pq-verify.mjs';
import { endpoint, validAddress } from '../../lib/public.mjs';

const ids = [
  'official_launcher', 'official_registry', 'bytecode', 'protocol_version',
  'signing_keys', 'launch_transaction', 'signed_parameters', 'ml_dsa_65', 'slh_dsa_128s'
];
const nativeValues = ['PASS', 'INVALID', 'NOT_ACTIVE', 'RPC_ERROR'];
const modes = ['EVM', 'NATIVE'];
const protocolId = 'PQFlap.Launcher.v1';
const version = '0.1-draft';
const keys = ['mlDsa65', 'slhDsaSha2_128s'];
const none = state => ({ standard: version, state, badges: [] });
const pair = (obj, valid) => obj && keys.every(k => Object.hasOwn(obj, k) && valid(obj[k]));

// Display policy for a fresh, in-process SDK 1.0.0 result, never for user-supplied JSON.
export function assess(chainId, ca, r) {
  if (chainId !== 56 || !validAddress(ca)) return none('OUT_OF_SCOPE');
  if (!r || r.sdkVersion !== '1.0.0' || r.manifest !== 'official' || r.rpcChainId !== 56 ||
      r.protocol?.id !== protocolId || r.protocol.version !== 1 ||
      !validAddress(r.token) || r.token.toLowerCase() !== ca.toLowerCase()) return none('UNVERIFIABLE');

  if (r.verdict === 'FAILED') return none('FAILED');
  if (r.verdict === 'NOT_OFFICIAL') {
    // An unknown runtime cannot establish absence from a trusted registry.
    return none(Array.isArray(r.checks) && r.checks.some(x=>x?.id==='bytecode' && x.status==='pass')
      ? 'NO_V1_RECORD' : 'UNVERIFIABLE');
  }
  if (r.verdict !== 'VERIFIED' || r.error !== null ||
      !Array.isArray(r.checks) || r.checks.length !== ids.length ||
      !ids.every(id => r.checks.some(x => x?.id === id && x.status === 'pass')) ||
      !modes.includes(r.mode) || !modes.includes(r.registryMode) ||
      (r.mode === 'NATIVE' && r.registryMode === 'EVM') ||
      typeof r.launch?.block !== 'string' || !/^[1-9][0-9]{0,19}$/.test(r.launch.block) ||
      BigInt(r.launch.block) < BigInt(OFFICIAL_MANIFEST.contracts.launcher.deployBlock) ||
      !Number.isInteger(r.keyVersion) || r.keyVersion < 0 || r.keyVersion > 0xffffffff ||
      typeof r.digest !== 'string' || !/^0x[0-9a-f]{64}$/i.test(r.digest) ||
      !pair(r.native, x => nativeValues.includes(x)) ||
      !(r.onchainEvm === null || pair(r.onchainEvm, x => typeof x === 'boolean'))) return none('UNVERIFIABLE');

  if (keys.some(k => r.native[k] === 'INVALID' || r.onchainEvm?.[k] === false)) return none('CONFLICT');
  const native = keys.every(k => r.native[k] === 'PASS');
  const token = ca.toLowerCase();
  return {
    standard: version, state: native ? 'SIGNED_NATIVE' : 'SIGNED',
    badges: native ? ['PQ-Signed', 'Native Verified'] : ['PQ-Signed'],
    chainId, token, protocol: protocolId, launchBlock: r.launch.block,
    launchMode: r.mode, registryModeNow: r.registryMode, keyVersion: r.keyVersion,
    digest: r.digest, sdkVersion: SDK_VERSION,
    mainnetNative: { mlDsa65: r.native.mlDsa65, slhDsaSha2_128s: r.native.slhDsaSha2_128s },
    verifyUrl: 'https://pqverify.xyz/verify?ca=' + token
  };
}

export async function verifyBadge(chainId, ca, { rpc = DEFAULT_RPC } = {}) {
  if (chainId !== 56 || !validAddress(ca)) return none('OUT_OF_SCOPE');
  try {
    // Pin the shipped manifest. Callers can choose a node, never an issuer or key.
    const fresh = await verify(ca, { rpc: endpoint(rpc) });
    return assess(chainId, ca, fresh);
  } catch {
    return none('UNVERIFIABLE');
  }
}
