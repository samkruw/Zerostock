// Original ContainerTrack ROI, image variants and Tesseract recognition, from
// samkruw/ContainerTrack ce930e822cfd5d43cf9e6b1005e80bf0716ee1c4 (index.html).
// Camera and result are adapted to the ZeroStock session and leave booking unchanged.
let library;
export function loadTesseract() {
  if(library)return library;
  library=new Promise((resolve,reject)=>{
    const script=document.createElement('script');
    script.src=new URL('./track-ocr/tesseract.min.js',document.baseURI).href;
    script.onload=()=>globalThis.Tesseract?.createWorker?resolve(globalThis.Tesseract):reject(Error('OCR nicht geladen.'));
    script.onerror=()=>reject(Error('OCR nicht geladen.'));
    document.head.append(script);
  }).catch(error=>{library=null;throw error;});
  return library;
}

export function originalRecognition($,getWorker) {
  function scannerFramePosition(){
    const video=$("scannerVideo"),stage=$("scannerStage"),frame=$("scanFrame");
    if(!video.videoWidth||!video.videoHeight)return;
    const sr=stage.getBoundingClientRect(),vr=video.getBoundingClientRect();
    const fw=Math.max(150,vr.width*.58),fh=Math.max(60,vr.height*.18);
    const left=(vr.left-sr.left)+(vr.width-fw)/2;
    const top=(vr.top-sr.top)+vr.height*.45-fh/2;
    frame.style.left=`${Math.max(6,left)}px`;frame.style.top=`${Math.max(6,top)}px`;
    frame.style.width=`${Math.min(fw,sr.width-12)}px`;frame.style.height=`${Math.min(fh,sr.height-12)}px`;
  }

  function roiFromFrame(){
    const v=$("scannerVideo"),f=$("scanFrame");
    if(!v.videoWidth||!v.videoHeight)return null;
    const vr=v.getBoundingClientRect(),fr=f.getBoundingClientRect();
    const left=Math.max(fr.left,vr.left),top=Math.max(fr.top,vr.top),right=Math.min(fr.right,vr.right),bottom=Math.min(fr.bottom,vr.bottom);
    if(right<=left||bottom<=top)return null;
    return {
      x:Math.round((left-vr.left)/vr.width*v.videoWidth),
      y:Math.round((top-vr.top)/vr.height*v.videoHeight),
      w:Math.round((right-left)/vr.width*v.videoWidth),
      h:Math.round((bottom-top)/vr.height*v.videoHeight)
    };
  }

  function canvasBlob(canvas){
    return new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(new Error("Canvas")),"image/jpeg",.95));
  }

  async function liveFrameBlob(mode){
    const roi=roiFromFrame();if(!roi)return null;
    const v=$("scannerVideo"),scale=Math.min(4,2200/Math.max(roi.w,roi.h));
    const w=Math.max(1,Math.round(roi.w*scale)),h=Math.max(1,Math.round(roi.h*scale));
    const canvas=document.createElement("canvas");canvas.width=w;canvas.height=h;
    const ctx=canvas.getContext("2d",{willReadFrequently:true});
    ctx.drawImage(v,roi.x,roi.y,roi.w,roi.h,0,0,w,h);
    const img=ctx.getImageData(0,0,w,h),d=img.data;
    for(let i=0;i<d.length;i+=4){
      const gray=.299*d[i]+.587*d[i+1]+.114*d[i+2];let val;
      if(mode==="invert")val=255-Math.max(0,Math.min(255,(gray-128)*1.95+128));
      else if(mode==="binary")val=gray>145?255:0;
      else if(mode==="invertBinary")val=gray>145?0:255;
      else val=Math.max(0,Math.min(255,(gray-128)*1.9+128));
      d[i]=d[i+1]=d[i+2]=val;
    }
    ctx.putImageData(img,0,0);return await canvasBlob(canvas);
  }

  async function recognizeLive(){
    const worker=await getWorker();
    for(const mode of ["invert","invertBinary","gray","binary"]){
      const blob=await liveFrameBlob(mode);if(!blob)continue;
      await worker.setParameters({
        tessedit_char_whitelist:"0123456789",
        tessedit_pageseg_mode:"7",
        preserve_interword_spaces:"0",
        user_defined_dpi:"300"
      });
      const res=await worker.recognize(blob);
      const digits=String(res?.data?.text||"").replace(/\D/g,"");
      if(digits.length===4)return digits;
    }
    return "";
  }

  return {scannerFramePosition,recognizeLive};
}

export function startOriginalScanner({isCurrent}) {
  if(!navigator.mediaDevices?.getUserMedia)throw Error('Live-Kamera nicht verfügbar. Bitte Foto-OCR oder manuelle Eingabe nutzen.');
  const overlay=document.createElement('dialog');
  overlay.className='ct-original-scan';
  overlay.setAttribute('aria-label','Container-Nummer live scannen');
  overlay.innerHTML=`<div class="os-top">
      <div><strong>Container-Nummer live scannen</strong><small>Nur die vier Ziffern gross und gerade in den Rahmen halten.</small></div>
      <button type="button" data-el="close" aria-label="Scanner schliessen">Schliessen</button>
    </div>
    <div class="os-stage" data-el="scannerStage">
      <video data-el="scannerVideo" autoplay playsinline muted></video>
      <div class="os-frame" data-el="scanFrame"><i></i></div>
      <div class="os-status" data-el="scannerValue" role="status">Kamera wird geöffnet …</div>
    </div>
    <div class="os-bottom">
      <button type="button" data-el="torch" aria-pressed="false" disabled>Licht</button>
      <button type="button" data-el="photo">Foto-OCR</button>
    </div>`;
  const $=name=>overlay.querySelector('[data-el="'+name+'"]');
  let stream, worker, closed=false, frameId, nextAt=0, torchBusy=false;
  let resolve,reject;
  const result=new Promise((res,rej)=>{resolve=res;reject=rej;});
  const video=$('scannerVideo'), status=$('scannerValue'), torch=$('torch');
  const root=new URL('./track-ocr/',document.baseURI);
  const {scannerFramePosition,recognizeLive}=originalRecognition($,()=>{
    if(!worker)worker=loadTesseract().then(api=>{
      if(closed)throw Error('Scanner geschlossen.');
      return api.createWorker('eng',1,{
        logger:()=>{},errorHandler:()=>{},
        gzip:false,workerBlobURL:false,workerPath:new URL('worker.min.js',root).href,
        corePath:root.href,langPath:root.href,cachePath:'container-track-v5'
      });
    });
    return worker;
  });
  const resize=()=>scannerFramePosition();
  const onHide=()=>{if(document.hidden)finish('');};
  function finish(value,error) {
    if(closed)return;
    closed=true;
    cancelAnimationFrame(frameId);
    document.removeEventListener('visibilitychange',onHide);
    window.removeEventListener('resize',resize);
    stream?.getTracks().forEach(track=>track.stop());
    video.srcObject=null;
    overlay.close();overlay.remove();
    if(worker)void worker.then(w=>w.terminate()).catch(()=>{});
    if(error)reject(error);else resolve(value);
  }
  async function loop(ts){
    if(closed)return;
    if(!isCurrent()){finish('');return;}
    if(ts>=nextAt){
      nextAt=ts+400;
      try {
        const number=await recognizeLive();
        if(closed)return;
        if(number){
          status.textContent=number;$('scanFrame').classList.add('hit');
          navigator.vibrate?.(70);
          setTimeout(()=>{if(isCurrent())finish(number);else finish('');},240);
          return;
        }
        status.textContent='Suche …';
      } catch(error) {
        if(!closed)finish('',Error('Live-Erkennung konnte nicht gestartet werden. Bitte Foto-OCR oder manuelle Eingabe nutzen.'));
        return;
      }
    }
    frameId=requestAnimationFrame(loop);
  }
  overlay.addEventListener('cancel',event=>{event.preventDefault();finish('');});
  overlay.addEventListener('close',()=>{if(!closed)finish('');});
  $('close').addEventListener('click',()=>finish(''));
  $('photo').addEventListener('click',()=>{finish(isCurrent()?null:'');});
  torch.addEventListener('click',async()=>{
    const track=stream?.getVideoTracks()[0];
    if(!track||!track.getCapabilities?.().torch||torchBusy)return;
    torchBusy=true;
    const enable=torch.getAttribute('aria-pressed')!=='true';
    try {
      await track.applyConstraints({advanced:[{torch:enable}]});
      if(!closed){torch.setAttribute('aria-pressed',String(enable));torch.textContent=enable?'Licht aus':'Licht';}
    } catch{if(!closed){status.textContent='Licht konnte nicht umgeschaltet werden.';}}
    finally{torchBusy=false;}
  });
  document.body.append(overlay);overlay.showModal();
  document.addEventListener('visibilitychange',onHide);
  window.addEventListener('resize',resize);
  void (async()=>{
    try{
      const s=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:1920},height:{ideal:1080}},audio:false});
      if(closed||!isCurrent()){s.getTracks().forEach(track=>track.stop());finish('');return;}
      stream=s;video.srcObject=s;await video.play();
      if(closed)return;
      const hasTorch=Boolean(s.getVideoTracks()[0]?.getCapabilities?.().torch);
      torch.disabled=!hasTorch;if(!hasTorch)torch.textContent='Kein Kameralicht';
      scannerFramePosition();status.textContent='Suche …';frameId=requestAnimationFrame(loop);
    }catch{if(!closed)finish('',Error('Kamera konnte nicht geöffnet werden. Bitte Kamerazugriff prüfen oder Foto-OCR nutzen.'));}
  })();
  return {result,close:()=>finish('')};
}
