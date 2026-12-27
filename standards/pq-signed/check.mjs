#!/usr/bin/env node
// A read-only integration example. Output is deliberately restricted to display fields.
import { verifyBadge } from './badge.mjs';

const [, , ca, ...extra] = process.argv;
if (!ca || extra.length) {
  console.error('Usage: node standards/pq-signed/check.mjs <BSC token address>');
  process.exitCode = 4;
} else {
  const result = await verifyBadge(56, ca, { rpc: process.env.BSC_RPC_URL });
  console.log(JSON.stringify(result, null, 2));
  process.exitCode = ({
    SIGNED: 0, SIGNED_NATIVE: 0, FAILED: 1, CONFLICT: 1,
    NO_V1_RECORD: 2, UNVERIFIABLE: 3, OUT_OF_SCOPE: 4
  })[result.state] ?? 3;
}
