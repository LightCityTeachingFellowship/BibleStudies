import {parseClipTranscript} from './caption-vtt.mjs';
const DAY=86400000, WEEK=7*DAY;
const idValid=id=>/^[\w-]{11}$/.test(id||'');
// The OAuth secret is held by the server; it is never sent to viewers or stored with captions.
export function createCaptionIndexer({db,save,credentials,send=fetch,now=Date.now,limit=20}) {
 const state=id=>db.doc('churchVideoActivity/captions/index/'+id);
 const fail=message=>{throw Error(message)};
 async function request(url,options={}) {const response=await send(url,{...options,redirect:'error',signal:AbortSignal.timeout(30000)});if(!response.ok){let reason='';try{reason=(await response.json())?.error?.errors?.[0]?.reason||''}catch{}const error=Error('YouTube caption service unavailable');error.unavailable=response.status===404||(response.status===403&&['forbidden','insufficientPermissions','captionNotFound'].includes(reason));throw error;}return response;}
 async function run() {
  let creds;try{creds=JSON.parse(credentials())}catch{fail('Caption connection is not configured')}
  const connections=Array.isArray(creds)?creds:[creds];
  if(!connections.length||connections.some(c=>!c?.clientId||!c.clientSecret||!c.refreshToken||!/^UC[\w-]{22}$/.test(c.channelId||'')))fail('Caption connection is not configured');
  if(new Set(connections.map(c=>c.channelId)).size!==connections.length)fail('Caption channels must be distinct');
  const channelsKey=connections.map(c=>c.channelId).sort().join(',');
  const catalogue=(await db.doc('churchVideoLibrary/current').get()).data();if(!Array.isArray(catalogue?.videos))fail('Video library unavailable');
  const ids=[...new Set(catalogue.videos.filter(v=>idValid(v.id)&&['public','members'].includes(v.visibility)).map(v=>v.id))];
  const status=new Map();for(let i=0;i<ids.length;i+=100){const group=ids.slice(i,i+100);const docs=await db.getAll(...group.map(state));docs.forEach((doc,j)=>status.set(group[j],doc.exists?doc.data():null));}
  const priority=id=>{const row=status.get(id);return !row?0:row.reason==='indexed'?2:1};
  const eligible=ids.filter(id=>{const row=status.get(id);return !row||(row.reason==='different-channel'&&row.channelsKey!==channelsKey)||!row.nextAttempt||row.nextAttempt<=now()}).sort((a,b)=>priority(a)-priority(b)).slice(0,Math.max(1,Math.min(20,limit)));
  if(!eligible.length)return {checked:0,indexed:0};
  const sessions=[];
  for(const connection of connections){
   const grant=await (await request('https://oauth2.googleapis.com/token',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:connection.clientId,client_secret:connection.clientSecret,refresh_token:connection.refreshToken,grant_type:'refresh_token'})})).json();
   if(typeof grant.access_token!=='string'||!grant.access_token)fail('Caption connection expired');
   sessions.push({channelId:connection.channelId,headers:{Authorization:'Bearer '+grant.access_token}});
  }
  let indexed=0,checked=0;
  for(const videoId of eligible){
   // Stop on API failures so quota or connection errors do not mark other videos unavailable.
   let owner=null;
   for(const session of sessions){
    const video=await (await request('https://www.googleapis.com/youtube/v3/videos?'+new URLSearchParams({part:'snippet',id:videoId,fields:'items(id,snippet/channelId)'}),{headers:session.headers})).json();
    const channelId=video.items?.find(item=>item.id===videoId)?.snippet?.channelId;
    if(channelId){owner=sessions.find(candidate=>candidate.channelId===channelId)||null;break;}
   }
   if(!owner){await state(videoId).set({nextAttempt:now()+WEEK,reason:'different-channel',channelsKey,checkedAt:now()});checked++;continue;}
   const headers=owner.headers;
   const tracks=await (await request('https://www.googleapis.com/youtube/v3/captions?'+new URLSearchParams({part:'snippet',videoId}),{headers})).json();
   const candidates=(tracks.items||[]).filter(t=>t.id&&t.snippet?.status!=='failed').sort((a,b)=>Number(a.snippet?.trackKind==='ASR')-Number(b.snippet?.trackKind==='ASR'));
   if(!candidates.length){await state(videoId).set({nextAttempt:now()+WEEK,reason:'no-captions',checkedAt:now()});checked++;continue;}
   const track=candidates[0];let response;
   try{response=await request('https://www.googleapis.com/youtube/v3/captions/'+encodeURIComponent(track.id)+'?tfmt=vtt',{headers});}catch(error){if(!error.unavailable)throw error;await state(videoId).set({nextAttempt:now()+WEEK,reason:'unavailable',checkedAt:now()});checked++;continue;}
   if(Number(response.headers.get('content-length')||0)>2000000){await state(videoId).set({nextAttempt:now()+30*DAY,reason:'too-large',checkedAt:now()});checked++;continue;}const body=await response.text();if(body.length>2000000){await state(videoId).set({nextAttempt:now()+30*DAY,reason:'too-large',checkedAt:now()});checked++;continue;}let cues;try{cues=parseClipTranscript(body)}catch{await state(videoId).set({nextAttempt:now()+WEEK,reason:'invalid-captions',checkedAt:now()});checked++;continue;}
   if(!cues.length){await state(videoId).set({nextAttempt:now()+WEEK,reason:'empty-captions',checkedAt:now()});checked++;continue;}
   try{await save({videoId,cues,language:track.snippet?.language||'',automatic:track.snippet?.trackKind==='ASR'});}catch(error){if(error.code!=='invalid-argument')throw error;await state(videoId).set({nextAttempt:now()+30*DAY,reason:'unsupported-captions',checkedAt:now()});checked++;continue;}
   await state(videoId).set({nextAttempt:now()+30*DAY,reason:'indexed',checkedAt:now()});indexed++;checked++;
  }
  return {checked,indexed};
 }
 return {run};
}
