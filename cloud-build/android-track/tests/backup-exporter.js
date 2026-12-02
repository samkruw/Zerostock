// ContainerTrack V18 IndexedDB backup, format 1. Photo bytes stay outside the JSON manifest.
(() => {
  const encoder = new TextEncoder();
  const reserved = new Set(['__proto__', 'prototype', 'constructor']);
  async function digest(bytes) {
    return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), x => x.toString(16).padStart(2, '0')).join('');
  }

  async function create(jobs, storage) {
    const blobs = [], parts = [];
    async function pack(value, path) {
      if (value instanceof Blob) {
        const sha256 = await digest(await value.arrayBuffer());
        const item = {path, size: value.size, type: value.type, sha256};
        if (typeof File !== 'undefined' && value instanceof File) {
          item.name = value.name;
          item.lastModified = value.lastModified;
        }
        blobs.push(item);
        parts.push(value);
        return null;
      }
      if (Array.isArray(value)) {
        const result = [];
        for (const [i, child] of value.entries()) result.push(await pack(child, [...path, i]));
        return result;
      }
      if (value && typeof value === 'object') {
        if (Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null) {
          throw Error('Unbekannter Metadatentyp. Die Sicherung wurde abgebrochen.');
        }
        const result = Object.create(null);
        for (const [key, child] of Object.entries(value)) {
          if (reserved.has(key)) throw Error('Ungültiger Metadatenschlüssel.');
          result[key] = await pack(child, [...path, key]);
        }
        return result;
      }
      if (value === null || ['string','boolean'].includes(typeof value) || Number.isFinite(value)) return value;
      throw Error('Unbekannter Metadatenwert. Die Sicherung wurde abgebrochen.');
    }
    const records = await pack(jobs, []);
    const manifest = encoder.encode(JSON.stringify({
      version: 1, source: 'containertrack-v12-db', createdAt: new Date().toISOString(),
      jobs: records, localStorage: storage, blobs
    }));
    const header = new Uint8Array(44);
    header.set(encoder.encode('CTBACK01'));
    new DataView(header.buffer).setUint32(8, manifest.length, true);
    header.set(new Uint8Array(await crypto.subtle.digest('SHA-256', manifest)), 12);
    return new Blob([header, manifest, ...parts], {type: 'application/octet-stream'});
  }
  window.ContainerTrackBackup = {create};
})();
