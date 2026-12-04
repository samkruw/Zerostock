import {formatOperationDate,jobDate} from './job-date.mjs';
import { makeZip } from './zip.mjs';

const utf8 = new TextEncoder();
const main = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const relationships = 'http://schemas.openxmlformats.org/package/2006/relationships';
const office = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const xml = value => String(value ?? '').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
function file(name, document) {
  return {name, data:utf8.encode('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'+document)};
}

// Same columns and in/out semantics as buildExcelText() in ContainerTrack.
// References are typed as inline strings, preserving leading zeros and literal formula-like text.
export function createWorkbook(job) {
  const delivery = job.mode === 'delivery';
  const meta = (delivery ? job.deliveryMeta : job.returnMeta) ?? {};
  const containers = job.containers ?? [];
  const values = [formatOperationDate(jobDate(job)), delivery ? 'OUT' : 'IN',
    job.kt ?? (delivery ? meta.zrh : job.reference), meta.order, containers.length,
    meta.additionalWork, containers.map(c=>c.number).join(', '), meta.quick];
  const headings = ['Datum','In/Out','KT','Order','Quantity','additional Work','Container Number','Quick'];
  const rows = [headings,values].map((row,i) => '<row r="'+(i+1)+'">'+row.map((value,j) => {
    const ref = String.fromCharCode(65+j)+(i+1);
    if (typeof value === 'number') return '<c r="'+ref+'"><v>'+value+'</v></c>';
    return '<c r="'+ref+'" t="inlineStr"><is><t xml:space="preserve">'+xml(value)+'</t></is></c>';
  }).join('')+'</row>').join('');
  return makeZip([
    file('[Content_Types].xml','<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>'),
    file('_rels/.rels','<Relationships xmlns="'+relationships+'"><Relationship Id="rId1" Type="'+office+'/officeDocument" Target="xl/workbook.xml"/></Relationships>'),
    file('xl/workbook.xml','<workbook xmlns="'+main+'" xmlns:r="'+office+'"><sheets><sheet name="Container Track" sheetId="1" r:id="rId1"/></sheets></workbook>'),
    file('xl/_rels/workbook.xml.rels','<Relationships xmlns="'+relationships+'"><Relationship Id="rId1" Type="'+office+'/worksheet" Target="worksheets/sheet1.xml"/></Relationships>'),
    file('xl/worksheets/sheet1.xml','<worksheet xmlns="'+main+'"><sheetData>'+rows+'</sheetData></worksheet>')
  ]);
}

// Reuse the original four-digit OCR fallback. Ambiguous readings require confirmation.
export function plateNumber(text) {
  const raw = String(text || '').toUpperCase().replace(/[OQD]/g,'0').replace(/[IL]/g,'1').replace(/S/g,'5').replace(/B/g,'8');
  const candidates = [...new Set(Array.from(raw.matchAll(/(?:^|\D)(\d{4})(?=\D|$)/g), match=>match[1]))];
  return candidates.length === 1 ? candidates[0] : '';
}

export function pathPart(value) {
  const part = String(value ?? '');
  if (!part || part.length > 120 || /[\u0000-\u001f\u007f/\\:*?"<>|#%]/.test(part) || /^[. ]|[. ]$/.test(part) || part === '..') {
    throw Error('Ungültiger Ordnername. KT oder Seriennummer prüfen.');
  }
  return part;
}
