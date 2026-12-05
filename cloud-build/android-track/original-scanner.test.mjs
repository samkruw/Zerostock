import {test} from 'node:test';
import assert from 'node:assert/strict';
import {originalRecognition} from './original-scanner.mjs';

test('original scan uses only the guide crop and accepts first exact four-digit result',async()=>{
  const original=globalThis.document;const crops=[],pixels=[],parameters=[];
  const rect=(left,top,width,height)=>({left,top,width,height,right:left+width,bottom:top+height});
  const video={videoWidth:1000,videoHeight:500,getBoundingClientRect:()=>rect(10,20,500,250)};
  const frame={getBoundingClientRect:()=>rect(160,100,150,60)};
  globalThis.document={createElement:()=>({
    getContext:()=>({
      drawImage:(...args)=>crops.push(args.slice(1,5)),
      getImageData:()=>({data:Uint8ClampedArray.from([160,160,160,255])}),
      putImageData:image=>pixels.push(image.data[0])
    }),
    toBlob:resolve=>resolve(new Blob(['frame'],{type:'image/jpeg'}))
  })};
  const outputs=['', '20260','0401','9999'];
  try {
    const scan=originalRecognition(name=>name==='scannerVideo'?video:frame,async()=>({
      setParameters:async p=>parameters.push(p),
      recognize:async()=>({data:{text:outputs.shift()}})
    }));
    assert.equal(await scan.recognizeLive(),'0401');
    assert.deepEqual(crops,Array.from({length:3},()=>[300,160,300,120]));
    assert.deepEqual(pixels,[65,0,189]); // inverted contrast, inverted binary, greyscale contrast
    assert.deepEqual(parameters,Array.from({length:3},()=>({
      tessedit_char_whitelist:'0123456789',tessedit_pageseg_mode:'7',preserve_interword_spaces:'0',user_defined_dpi:'300'
    })));
    assert.deepEqual(outputs,['9999']);
  }finally{globalThis.document=original;}
});
