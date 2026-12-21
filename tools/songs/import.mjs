import {readdir,stat,mkdir,open,unlink,readFile} from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import {createHash} from 'node:crypto';
import {join,relative,resolve} from 'node:path';
import {ROOT,client,probe,digest,save} from '../audio-library/import.mjs';
const source=resolve(process.argv[2]||''),work=join(ROOT,'tools/audio-library/work/lightcity-songs');
const Bucket='lightcity-audio',catalogKey='songs/catalog.json';
// Retry factories recreate request bodies, including file streams, on every attempt.
async function retryStorage(operation){
 for(let attempt=0;;attempt++){
  try{return await operation();}catch(error){
   const status=error.$metadata?.httpStatusCode;
   const code=error.code||error.cause?.code||'';
   const temporary=error.$retryable||[408,429,500,502,503,504].includes(status)||/ECONNRESET|ETIMEDOUT|EAI_AGAIN|ENETUNREACH|EHOSTUNREACH|UND_ERR_|TimeoutError|RequestTimeout/.test(code+' '+error.name+' '+error.message);
   if(!temporary||attempt>=5)throw error;
   const seconds=Math.min(60,5*2**attempt);
   console.warn(`Temporary storage connection failure; retrying in ${seconds}s (${attempt+1}/5).`);
   await recordActivity('running',`Connection interrupted. Retrying upload in ${seconds} seconds.`);
   await new Promise(resolve=>setTimeout(resolve,seconds*1000));
  }
 }
}
const sendStorage=(command)=>retryStorage(()=>s3.send(command()));
async function walk(dir){const out=[];for(const e of await readdir(dir,{withFileTypes:true})){const path=join(dir,e.name);if(e.isDirectory())out.push(...await walk(path));else if(e.isFile()&&/\.mp3$/i.test(e.name))out.push(path);}return out;}
await mkdir(work,{recursive:true});const lock=join(work,'import.lock');
let handle;try{handle=await open(lock,'wx');await handle.writeFile(String(process.pid));}catch{throw Error('An song import is already running. Check its status before restarting.');}
let s3, currentTitle = null;
const activityPath = join(work, 'activity.json');
const recordActivity = (state, message) => save(activityPath, {
 pid: process.pid, state, title: currentTitle, message,
});
try{
 await recordActivity('running');
 const remote=await client();s3=remote.s3;const {sdk}=remote;
 const get=async()=>{try{return await retryStorage(async()=>{const result=await s3.send(new sdk.GetObjectCommand({Bucket,Key:catalogKey}));const value=JSON.parse(await result.Body.transformToString());Object.defineProperty(value,'_etag',{value:result.ETag||null});return value;});}catch(e){if(e.$metadata?.httpStatusCode===404)return {version:1,recordings:[]};throw e;}};
 const catalog=await get();if(!Array.isArray(catalog.recordings))throw Error('Song catalogue is invalid');
 // Exclude only the exact unavailable file versions the administrator cleared.
 // A replaced or modified recording is automatically eligible on the next run.
 let excluded=[];try{excluded=JSON.parse(await readFile(join(work,'excluded.json'),'utf8'));if(!Array.isArray(excluded))throw Error('Invalid archive exclusion list');}catch(error){if(error.code!=='ENOENT')throw error;}
 const files=[];for(const path of await walk(source)){const rel=relative(source,path).replaceAll('\\','/'),previous=excluded.find(item=>item.relative===rel);if(previous){const info=await stat(path);if(info.size===previous.size&&info.mtimeMs===previous.mtimeMs)continue;}files.push(path);}files.sort((a,b)=>a.localeCompare(b));
 await save(join(work,'inventory.json'),files.map(path=>({path,relative:relative(source,path)})));
 console.log(`Found ${files.length} MP3 files. Originals will be preserved.`);
 const statusPath=join(work,'status.json');
 const skippedPath=join(work,'skipped.json');
 const skipped=[];
 let completed=0, lastTitle=null;
 const recordProgress=()=>save(statusPath,{completed,total:files.length,lastTitle,updatedAt:new Date().toISOString()});
 await recordProgress();
 for(const path of files){
  const rel=relative(source,path).replaceAll('\\','/'),id=createHash('sha256').update('lightcity-song:'+(process.argv[3] ? process.argv[3]+'\0' : '')+rel).digest('hex').slice(0,32),Key=`songs/${id}.mp3`;
  const before=await stat(path),existing=catalog.recordings.find(r=>r.id===id);
  if(existing?.sha256&&existing.bytes===before.size){const verified=await sendStorage(()=>new sdk.HeadObjectCommand({Bucket,Key}));if(verified.Metadata?.sha256===existing.sha256&&Number(verified.ContentLength)===before.size){completed++;lastTitle=existing.title;await recordProgress();continue;}}
  currentTitle = rel.split('/').at(-1).replace(/\.mp3$/i, '');
  await recordActivity('running');
  let info;
  try {
   info=await probe(path);
  } catch(error) {
   if (!/^Media processing failed \(\d+\):/.test(error.message) ||
       !/Invalid data found when processing input|Failed to find two consecutive MPEG audio frames|Failed to read frame size/i.test(error.message)) throw error;
  }
  const stream=info?.streams?.find(s=>s.codec_type==='audio'),durationSeconds=Number(info?.format?.duration);
  if(!stream||!Number.isFinite(durationSeconds)||durationSeconds<=0){
   skipped.push({id,relative:rel,title:currentTitle,reason:'No readable audio with a valid duration'});
   await save(skippedPath,skipped);
   console.warn('Skipped unreadable audio: '+rel);
   continue;
  }
  const parts=rel.split('/'),filename=parts.at(-1).replace(/\.mp3$/i,''),title=filename.replace(/\s*\(\(?LightCity\)?\)\s*/gi,' ').trim()||filename;
  const year=parts.slice(0,-1).find(x=>/^(19|20)\d{2}$/.test(x))||'';
  const sha256=await digest(path);let head;
  try{head=await sendStorage(()=>new sdk.HeadObjectCommand({Bucket,Key}));}catch(e){if(e.$metadata?.httpStatusCode!==404)throw e;}
  if(head&&(head.Metadata?.sha256!==sha256||Number(head.ContentLength)!==before.size))throw Error(`Existing song object differs: ${rel}`);
  if(!head){console.log(`Uploading ${completed+1}/${files.length}: ${title}`);
   await retryStorage(async()=>{const body=createReadStream(path);try{return await s3.send(new sdk.PutObjectCommand({Bucket,Key,Body:body,ContentLength:before.size,ContentType:'audio/mpeg',Metadata:{sha256}}));}finally{body.destroy();}});
   head=await sendStorage(()=>new sdk.HeadObjectCommand({Bucket,Key}));
  }
  const after=await stat(path);if(after.size!==before.size||after.mtimeMs!==before.mtimeMs||Number(head.ContentLength)!==before.size||head.Metadata?.sha256!==sha256)throw Error(`Verification failed: ${rel}`);
  const entry={id,title:existing?.title||title,group:'LightCity Songs',year,series:parts.slice(0,-1).filter(x=>x!==year).join(' / '),durationSeconds,bytes:before.size,sha256,...(existing?.hidden===true?{hidden:true}:{})};
  let latest;
  for(let attempt=0;;attempt++){
   latest=await get();const current=latest.recordings.find(r=>r.id===id);
   const updated={...current,...entry,title:current?.title||entry.title,...(current?.hidden===true?{hidden:true}:{})};
   latest.recordings=latest.recordings.filter(r=>r.id!==id);latest.recordings.push(updated);
   latest.recordings.sort((a,b)=>String(b.year).localeCompare(String(a.year))||a.title.localeCompare(b.title));
   try{await sendStorage(()=>new sdk.PutObjectCommand({Bucket,Key:catalogKey,Body:JSON.stringify(latest),ContentType:'application/json',CacheControl:'no-cache',...(latest._etag?{IfMatch:latest._etag}:{IfNoneMatch:'*'})}));break;}
   catch(error){if(error.$metadata?.httpStatusCode!==412||attempt>=3)throw error;}
  }
  catalog.recordings=latest.recordings;completed++;lastTitle=title;await recordProgress();
  console.log(`Published ${completed}/${files.length}: ${title}`);
 }
 await recordProgress();
 await save(skippedPath,skipped);
 if(skipped.length){
  currentTitle=skipped[0].title;
  const message=skipped.length+' unreadable recording(s) skipped. All readable recordings were uploaded. See skipped.json for the list, then retry after replacing any damaged files.';
  await recordActivity('failed',message);
  console.warn(message);
 }else{
  currentTitle=null;
  await recordActivity('complete');
  console.log('Song import complete. All original files preserved.');
 }
}catch(error){
 const message = /unusable audio|media processing failed/i.test(error.message)
  ? 'The recording could not be read as audio. Check that the file opens and is available locally.'
  : 'The import was interrupted. Check the connection and local files, then retry.';
 await recordActivity('failed', message).catch(() => {});
 console.error('Song import paused: '+error.message);
 process.exitCode=1;
}finally{s3?.destroy();await handle.close();await unlink(lock);}
