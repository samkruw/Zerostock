import {sha256} from '@noble/hashes/sha256';
import {bytesToHex} from '@noble/hashes/utils';
import {Buffer as BrowserBuffer} from 'buffer';

// Only the Node-compatible encoding operations used by this offline bundle.
const base64url=value=>value.toString('base64').replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
export const Buffer={byteLength:BrowserBuffer.byteLength,from(...args){
  const value=BrowserBuffer.from(...args),write=value.toString.bind(value);
  value.toString=(encoding,...range)=>encoding==='base64url'?base64url(value.subarray(...range)):write(encoding,...range);
  return value;
}};
// Only the SHA-256 operations used by the local fixture, not a signing backend.
export function createHash(name){
  if(name!=='sha256')throw Error('Local test hash policy');
  const state=sha256.create();
  const api={update(value){state.update(typeof value==='string'?new TextEncoder().encode(value):value);return api;},
    digest(format){if(format==='hex')return bytesToHex(state.digest());
      if(format==='base64url')return base64url(BrowserBuffer.from(state.digest()));
      throw Error('Local test encoding');}};
  return api;
}
export const randomUUID=()=>crypto.randomUUID();
