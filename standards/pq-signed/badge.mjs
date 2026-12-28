// PQ-Signed draft 0.2 · BSC / PQ Launch V1. No access to signing keys.
// Use verifyBadge() on a trusted host. The policy below cannot authenticate a JSON report.
import { verify, DEFAULT_RPC, OFFICIAL_MANIFEST, SDK_VERSION } from '../../dist/pq-verify.mjs';
import { endpoint, issuanceProtocol, validAddress } from '../../lib/public.mjs';

const ids = [
  'official_launcher', 'official_registry', 'bytecode', 'protocol_version',
  'signing_keys', 'launch_transaction', 'signed_parameters', 'ml_dsa_65', 'slh_dsa_128s'
];
const nativeValues = ['PASS', 'INVALID', 'NOT_ACTIVE', 'RPC_ERROR'];
const modes = ['EVM', 'NATIVE'];
const version = '0.2-draft';
// PQCas20Launcher.platformQuote(), immutable in the pinned BSC deployment.
const platformQuote = '0x19fe6ad4389ec7053fce35d12cd2573148b07777';
const keys = ['mlDsa65', 'slhDsaSha2_128s'];
const none = state => ({ standard: version, state, badges: [] });
const pair = (obj, valid) => obj && keys.every(k => Object.hasOwn(obj, k) && valid(obj[k]));
const word = x => typeof x === 'string' && /^0x[0-9a-fA-F]{64}$/.test(x);
const uint = (x, bits) => typeof x === 'string' && /^(0|[1-9]\d{0,38})$/.test(x) && BigInt(x) < (1n << bits);

// The SDK rebuilds and verifies the digest. Also require the report fields for
// the selected signing domain, including zero values in a launch without a buy.
function validTerms(r) {
  const s = r.signed;
  if (!s || !['name', 'symbol', 'meta'].every(k => typeof s[k] === 'string') ||
      s.keyVersion !== r.keyVersion || !validAddress(s.quoteToken) ||
      !uint(s.firstBuy, 96n) || !uint(s.deadline, 64n) || s.deadline === '0') return false;
  if (r.launchMode === 'tax') return [100, 200, 300].includes(s.taxRate);
  const direct = s.quoteToken.toLowerCase() === platformQuote;
  return s.taxRate === 0 && uint(s.minOut, 128n) && (s.minOut === '0') === (s.firstBuy === '0') &&
    Number.isInteger(s.antiFarmerDays) && s.antiFarmerDays >= 0 && s.antiFarmerDays <= 365 &&
    word(s.salt) && word(s.extensionID) && typeof s.extensionData === 'string' &&
    /^0x(?:[0-9a-fA-F]{2})*$/.test(s.extensionData) &&
    (BigInt(s.extensionID) !== 0n) === direct && (s.extensionData !== '0x') === direct;
}

// Display policy for a fresh, in-process SDK result, never for user-supplied JSON.
export function assess(chainId, ca, r) {
  if (chainId !== 56 || !validAddress(ca)) return none('OUT_OF_SCOPE');
  if (!r || r.sdkVersion !== SDK_VERSION || r.manifest !== 'official' || r.rpcChainId !== 56 ||
      r.protocol?.version !== 1 || !['PQFlap.Launcher.v1', 'PQFlap.Cas20.v1'].includes(r.protocol.id) ||
      !validAddress(r.token) || r.token.toLowerCase() !== ca.toLowerCase()) return none('UNVERIFIABLE');

  if (r.verdict === 'FAILED') return none('FAILED');
  if (r.verdict === 'NOT_OFFICIAL') {
    // An unknown runtime cannot establish absence from a trusted registry.
    return none(r.error === null && r.launchMode === null && Array.isArray(r.checks) &&
      r.checks.some(x => x?.id === 'bytecode' && x.status === 'pass') &&
      r.checks.some(x => x?.id === 'official_launcher' && x.status === 'fail')
      ? 'NO_V1_RECORD' : 'UNVERIFIABLE');
  }
  const protocolId = issuanceProtocol(r);
  const launcher = r.launchMode === 'cas20' ? OFFICIAL_MANIFEST.cas20?.launcher : OFFICIAL_MANIFEST.contracts.launcher;
  if (r.verdict !== 'VERIFIED' || r.error !== null || !protocolId || !launcher ||
      !Array.isArray(r.checks) || r.checks.length !== ids.length ||
      !ids.every(id => r.checks.some(x => x?.id === id && x.status === 'pass')) ||
      r.checks.find(x => x.id === 'official_launcher').detail !== launcher.address ||
      !modes.includes(r.mode) || !modes.includes(r.registryMode) ||
      (r.mode === 'NATIVE' && r.registryMode === 'EVM') ||
      !uint(r.launch?.block, 64n) || BigInt(r.launch.block) < BigInt(launcher.deployBlock) ||
      !Number.isInteger(r.keyVersion) || r.keyVersion < 0 || r.keyVersion > 0xffffffff ||
      !word(r.digest) || !validTerms(r) ||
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
