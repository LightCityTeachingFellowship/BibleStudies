import {gzipSync,gunzipSync} from 'node:zlib';
import {requireStudioAdmin} from './studio-publishing.mjs';
import {canonicalVideo} from './learning-core.mjs';

// Caption documents live under churchVideoActivity, which is server-only in Firestore rules.
export function createCaptionSearch({db,auth,fail,emails}) {
 const deps={db,auth,fail,emails};
 const invalid=message=>{throw new fail('invalid-argument',message)};
 async function video(id) {
  if(!/^[\w-]{11}$/.test(id||'')) invalid('Choose a valid video.');
  const data=(await db.doc('churchVideoLibrary/current').get()).data();
  if(!Array.isArray(data?.videos)) throw new fail('unavailable','The video library is unavailable.');
  const row=canonicalVideo(data.videos,id);
  if(!row||!['public','members'].includes(row.visibility)) throw new fail('not-found','This video is unavailable.');
  return row;
 }
 const ref=id=>db.doc('churchVideoActivity/captions/transcripts/'+id);
 async function save({videoId,cues,language,automatic}) {
  const row=await video(videoId);
  if(row.id!==videoId) invalid('Select the current video.');
  if(!Array.isArray(cues)||!cues.length||cues.length>20000||Buffer.byteLength(JSON.stringify(cues),'utf8')>850000) invalid('Caption data is empty or too large.');
  let last=-1;
  const clean=cues.map(c=>{const start=Number(c?.start),end=Number(c?.end),text=typeof c?.text==='string'?c.text.trim():'';if(!Number.isFinite(start)||!Number.isFinite(end)||start<0||end<=start||end>172800||start<last||!text||text.length>2000)invalid('Caption data is invalid.');last=start;return {start,end,text};});
  await ref(videoId).set({videoId,cuesGzip:gzipSync(Buffer.from(JSON.stringify(clean),'utf8')),language:String(language||'').slice(0,30),automatic:automatic===true,updatedAt:Date.now()});
  return {count:clean.length};
 }
 async function manage(request) {await requireStudioAdmin(request,deps);return save(request.data||{});}
 async function read(request) {
  const row=await video(request.data?.videoId);
  if(row.visibility==='members') {
   const uid=request.auth?.uid;if(!uid||request.auth?.token?.firebase?.sign_in_provider==='anonymous')throw new fail('permission-denied','Church membership is required.');
   const [user,member]=await Promise.all([auth.getUser(uid),db.doc('churchMembers/'+uid).get()]);
   if(user.disabled||!user.emailVerified||!member.exists||member.data()?.active!==true)throw new fail('permission-denied','Church membership is required.');
  }
  const snap=await ref(row.id).get();if(!snap.exists)return {available:false};
  const data=snap.data();const compressed=data.cuesGzip;const bytes=compressed?.toBuffer?.()||compressed;const cues=bytes?JSON.parse(gunzipSync(bytes,{maxOutputLength:1000000}).toString('utf8')):data.cues;return {available:true,cues,language:data.language,automatic:data.automatic};
 }
 return {manage,read,save};
}
