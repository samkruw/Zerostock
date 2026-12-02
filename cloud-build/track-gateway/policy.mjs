import {createHash} from 'node:crypto';

export const permissions = ['read','write','photos','export','upload','import'];
export const appPackage = 'ch.zerogen.zerostock';
const certificate = Buffer.from('ea278794174af099e57faae01bc8c209a0fbc4fd95dfb3b702d8fa75a9436f8a','hex').toString('base64url');

export function fail(status, message) {
  throw Object.assign(new Error(message), {status});
}
export function grants(profile, assigned = {}) {
  if (!profile || profile.active === false || !['admin','employee'].includes(profile.role)) fail(403,'Kein Modulzugriff.');
  const admin = profile.role === 'admin';
  const result = Object.fromEntries(permissions.map(key => [key, admin || (assigned?.read === true && assigned?.[key] === true)]));
  if (!result.read) fail(403,'Kein Modulzugriff.');
  return result;
}
export function validateGrants(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input) ||
      Object.keys(input).length !== permissions.length ||
      !permissions.every(key => typeof input[key] === 'boolean') ||
      (!input.read && permissions.some(key => input[key]))) fail(400,'Ungültige Berechtigungen.');
  return Object.fromEntries(permissions.map(key=>[key,input[key]]));
}
export function validId(input) {
  if (typeof input !== 'string' || !input || input.length > 128 || /[.#$/\[\]\u0000-\u001f\u007f]/.test(input)) fail(400,'Ungültige Kennung.');
  return input;
}
export function requestHash(uid, idToken, message) {
  return createHash('sha256').update(JSON.stringify(['zerostock.track.v1',uid,idToken,message])).digest('base64url');
}
export function checkAttestation(verdict, expected, now = Date.now()) {
  const request = verdict?.requestDetails, app = verdict?.appIntegrity, device = verdict?.deviceIntegrity;
  const timestamp = Number(request?.timestampMillis);
  if (request?.requestPackageName !== appPackage || request?.requestHash !== expected ||
      !Number.isFinite(timestamp) || timestamp > now+10000 || timestamp < now-120000 ||
      app?.appRecognitionVerdict !== 'PLAY_RECOGNIZED' || app.packageName !== appPackage ||
      !app.certificateSha256Digest?.includes(certificate) ||
      !device?.deviceRecognitionVerdict?.includes('MEETS_DEVICE_INTEGRITY')) fail(403,'Android-Gerätenachweis abgelehnt.');
}
