import {sha256} from '@noble/hashes/sha256';
import {bytesToHex} from '@noble/hashes/utils';
export {Buffer} from 'buffer';
// Only the SHA-256 operations used by the local fixture, not a signing backend.
export function createHash(name){
  if(name!=='sha256')throw Error('Local test hash policy');
  const state=sha256.create();
  const api={update(value){state.update(typeof value==='string'?new TextEncoder().encode(value):value);return api;},
    digest(format){if(format!=='hex')throw Error('Local test encoding');return bytesToHex(state.digest());}};
  return api;
}
export const randomUUID=()=>crypto.randomUUID();
