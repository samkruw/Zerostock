// Same Tesseract.js v5 and English best_int model used by standalone ContainerTrack.
// Package archives are pinned and verified before extracting allowlisted files.
import {gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const packages=[
  ['tesseract.js','tesseract.js-5.1.1','0d08b3722256aacfc652d03b68183a9ed3c997b54778842e7db73ff08a6ae81a',{
    'dist/tesseract.min.js':'tesseract.min.js','dist/worker.min.js':'worker.min.js','LICENSE.md':'tesseract-LICENSE.md'
  }],
  ['tesseract.js-core','tesseract.js-core-5.1.1','8c1c83c01ecbfcaeb62a5a2d1023ea98162cad082aa47b9c2c39c129847dba8a',{
    'tesseract-core-lstm.wasm.js':'tesseract-core-lstm.wasm.js',
    'tesseract-core-simd-lstm.wasm.js':'tesseract-core-simd-lstm.wasm.js',
    'tesseract-core-lstm.wasm':'tesseract-core-lstm.wasm',
    'tesseract-core-simd-lstm.wasm':'tesseract-core-simd-lstm.wasm',
    'LICENSE':'tesseract-core-LICENSE'
  }],
  ['@tesseract.js-data/eng','eng-1.0.0','c9bddf2e2f0a214ac7918f3f4a3caf45e09ce8674fe26662ae7787ac8927f7bb',{
    '4.0.0_best_int/eng.traineddata.gz':'eng.traineddata'
  }]
];
export const ocrAssets=packages.flatMap(([, , ,files])=>Object.values(files).map(name=>'track-ocr/'+name));
export function stageOcr(dir){
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'track-ocr-'));
  try{
    const target=path.join(dir,'track-ocr');
    fs.mkdirSync(target,{recursive:true});
    for(const [pkg,file,expected,assets] of packages){
      const archive=path.join(tmp,file+'.tgz');
      execFileSync('curl',['-fLsS','--retry','2','--max-time','90','https://registry.npmjs.org/'+pkg+'/-/'+file+'.tgz','-o',archive]);
      const sha=createHash('sha256').update(fs.readFileSync(archive)).digest('hex');
      if(sha!==expected)throw Error('Unexpected OCR package checksum: '+pkg);
      for(const [source,name] of Object.entries(assets)){
        const value=execFileSync('tar',['-xOf',archive,'package/'+source],{maxBuffer:32*1024*1024});
        // Android packaging transparently strips .gz and expands these assets.
        // Stage the expanded model ourselves so the APK matches the verified staging.
        fs.writeFileSync(path.join(target,name),source.endsWith('.gz')?gunzipSync(value):value);
      }
    }
  } finally { fs.rmSync(tmp,{recursive:true,force:true}); }
  if(JSON.stringify(fs.readdirSync(path.join(dir,'track-ocr')).sort())!==JSON.stringify(ocrAssets.map(name=>name.split('/')[1]).sort()))
    throw Error('Unexpected Android OCR asset');
}
