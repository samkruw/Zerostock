import {startOriginalScanner} from './original-scanner.mjs';
import {Capacitor,registerPlugin} from '@capacitor/core';
import {Filesystem,Directory} from '@capacitor/filesystem';
import {LocalNotifications} from '@capacitor/local-notifications';
import {createWorkbook} from './workbook.mjs';
import {galleryEntries} from './workflow.mjs';
import {mailPhotoBatchSize,mailPhotoMaxBytes} from './mail-photos.mjs';
import {createJobArchive} from './job-archive.mjs';
const native=registerPlugin('TrackMedia');
async function base64(blob){
  const bytes=new Uint8Array(await blob.arrayBuffer());
  let text='';for(let i=0;i<bytes.length;i+=8192)text+=String.fromCharCode(...bytes.subarray(i,i+8192));
  return btoa(text);
}
function component(value){return encodeURIComponent(String(value)).replaceAll('.','%2E');}
export function createMedia({uid,isCurrent,approve}){
  const urls=new Set();
  let scanner;
  function current(){if(!isCurrent()||Capacitor.getPlatform()!=='android')throw Error('Android-Sitzung beendet.');}
  async function permit(p){current();await approve(p);current();}
  async function save(blob,path){
    await permit('photos');
    const data=await base64(blob);current();
    await Filesystem.writeFile({path,directory:Directory.Data,data,recursive:true});
    current();return {path,type:blob.type,size:blob.size,capturedAt:Date.now()};
  }
  function photoPath(photo){
    photo=(photo?.path||photo?.contentHash)?photo:photo?.blob;
    const prefix='container-track/'+component(uid)+'/';
    if(!photo?.path && /^[a-f0-9]{64}$/.test(photo?.contentHash||''))photo={...photo,path:prefix+'photos/'+photo.contentHash+'.jpg'};
    if(typeof photo?.path!=='string'||!photo.path.startsWith(prefix)||photo.path.includes('..'))throw Error('Ungültiger Fotopfad.');
    return photo.path;
  }
  async function read(photo){
    await permit('photos');
    const path=photoPath(photo);
    let data;
    try{({data}=await Filesystem.readFile({path,directory:Directory.Data}));}
    catch{throw Error('Das Foto ist auf diesem Gerät nicht gespeichert.');}
    current();
    const bytes=Uint8Array.from(atob(data),ch=>ch.charCodeAt(0));
    return new Blob([bytes],{type:photo.type||'image/jpeg'});
  }
  async function describePhoto(blob){
    const hash=[...new Uint8Array(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer()))].map(v=>v.toString(16).padStart(2,'0')).join('');
    return {path:'container-track/'+component(uid)+'/photos/'+hash+'.jpg',type:blob.type,size:blob.size,capturedAt:0};
  }
  async function importPhoto({blob}){
    const descriptor=await describePhoto(blob);
    await save(blob,descriptor.path);
    return descriptor;
  }
  return {
    async capturePhoto(){
      await permit('photos');
      const capture=await native.capture();current();
      try{
        const response=await fetch(Capacitor.convertFileSrc(capture.uri));
        if(!response.ok)throw Error('Foto konnte nicht gelesen werden.');
        return {...await importPhoto({blob:await response.blob()}),capturedAt:Date.now()};
      }finally{await native.releaseCapture({name:capture.name});}
    },
    importPhoto, describePhoto,
    async saveMigrationBackup(file){
      await permit('import');
      const data=await base64(file);current();
      await Filesystem.writeFile({path:'container-track/'+component(uid)+'/backups/'+Date.now()+'.ctbackup',directory:Directory.Data,data,recursive:true});
      current();
    },
    async preview(photo){
      const blob=await read(photo);current();
      const url=URL.createObjectURL(blob);urls.add(url);return url;
    },
    async scanLivePlate(){
      await permit('photos');
      scanner=startOriginalScanner({isCurrent});
      try{const result=await scanner.result;current();return result;}
      finally{scanner=null;}
    },
    async recognizePlate(){await permit('photos');const result=await native.capture({ocr:true});current();return result.text||'';},
    async exportJob(job,{includeWorkbook=true,asArchive=false,mailPart=0}={}){
      await permit('export');
      const root='container-track-share/'+crypto.randomUUID();
      const files=[];
      async function attachment(blob,name){
        current();const path=root+'/'+name;
        const data=await base64(blob);await permit('export');
        await Filesystem.writeFile({path,directory:Directory.Cache,data,recursive:true});
        files.push(path);
      }
      if(asArchive){
        await attachment(await createJobArchive(job,read),component(job.kt)+'.zip');
      }else{
        if(includeWorkbook)await attachment(createWorkbook(job),component(job.kt)+'.xlsx');
        const entries=galleryEntries(job);
        if(!includeWorkbook&&(!Number.isInteger(mailPart)||mailPart<0||mailPart>=Math.max(1,Math.ceil(entries.length/mailPhotoBatchSize))))
          throw Error('Ungültiger Mail-Teil.');
        const selected=includeWorkbook?entries:entries.slice(mailPart*mailPhotoBatchSize,(mailPart+1)*mailPhotoBatchSize);
        for(const entry of selected){
          const name=String(entry.index+1).padStart(2,'0')+'-'+component(entry.container.number)+'-'+String(entry.ordinal).padStart(2,'0')+'.jpg';
          if(includeWorkbook)await attachment(await read(entry.photo),name);
          else{
            await permit('photos');await permit('export');
            const path=root+'/'+name,source=photoPath(entry.photo);
            const prepared=await native.prepareEmailPhoto({source,path});
            if(!Number.isSafeInteger(prepared?.bytes)||prepared.bytes<1||prepared.bytes>mailPhotoMaxBytes)
              throw Error('Foto konnte nicht auf Mailgrösse verkleinert werden.');
            files.push(path);
          }
        }
      }
      await permit('export');
      if(!files.length)throw Error('Keine Fotos zum Teilen vorhanden.');
      const dialogTitle=asArchive?'ZIP-Archiv teilen':includeWorkbook?'Auftrag teilen':'Fotos per E-Mail teilen';
      const parts=!asArchive&&!includeWorkbook?Math.ceil(galleryEntries(job).length/mailPhotoBatchSize):1;
      const title=job.kt+(parts>1?' · Teil '+(mailPart+1)+'/'+parts:'');
      await native.shareAttachments({title,text:'Container Track · '+job.kt+' · '+job.reference,files,dialogTitle});
    },
    async scheduleLogger(timer){
      await permit('write');
      let permission=await LocalNotifications.checkPermissions();
      if(permission.display!=='granted')permission=await LocalNotifications.requestPermissions();
      current();
      if(permission.display!=='granted')throw Error('Benachrichtigungen bitte in Android erlauben.');
      let id=0;for(const char of timer.id)id=(id*31+char.charCodeAt(0))>>>0;
      await LocalNotifications.schedule({notifications:[{id:1000000000+id%1000000000,title:'Container Track · Logger',body:timer.reference||timer.kt,
        schedule:{at:new Date(Math.max(Date.now()+1000,timer.dueAt)),allowWhileIdle:true},extra:{uid,trackTimerId:timer.id}}]});
    },
    async cancelLogger(timer){
      await permit('write');let id=0;for(const char of timer.id)id=(id*31+char.charCodeAt(0))>>>0;
      await LocalNotifications.cancel({notifications:[{id:1000000000+id%1000000000}]});
    },
    closeScanner(){scanner?.close();},
    dispose(){scanner?.close();for(const url of urls)URL.revokeObjectURL(url);urls.clear();}
  };
}
