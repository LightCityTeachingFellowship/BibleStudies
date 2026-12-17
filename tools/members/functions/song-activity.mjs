import {getSongs} from './song-catalog.mjs';
const valid=id=>typeof id==='string'&&/^[a-f0-9]{32}$/.test(id);
function progress(data) {
 const {seconds,duration}=data;
 if(!Number.isFinite(duration)||duration<=0||!Number.isFinite(seconds)||seconds<0||seconds>duration)return {};
 return {seconds,duration,completed:seconds>=duration-Math.min(5,duration*.05)};
}
export function createSongActivity({auth,db,fail,now=Date.now,songs=getSongs}) {
 async function identity(request){const uid=request.auth?.uid;if(!uid||request.auth?.token?.firebase?.sign_in_provider==='anonymous')throw new fail('unauthenticated','Sign in to sync songs.');if(request.data?.accountUid!==uid)throw new fail('permission-denied','Your account changed.');const user=await auth.getUser(uid);if(user.disabled||!user.emailVerified||!user.providerData?.length)throw new fail('permission-denied','Use a verified account.');return uid;}
 const col=(uid,view)=>db.collection(`churchVideoActivity/${uid}/songs_${view}`);
 async function catalogue(){try{return new Map((await songs()).map(x=>[x.id,x]));}catch{throw new fail('unavailable','The song catalogue is unavailable. Please retry.');}}
 return {
  async get(request){const uid=await identity(request), map=await catalogue(), [saved,history,plays]=await Promise.all(['saved','history','plays'].map(v=>col(uid,v).orderBy('updatedAt','desc').limit(500).get()));return Object.fromEntries([['saved',saved],['history',history],['plays',plays]].map(([name,page])=>[name,page.docs.filter(d=>map.has(d.id)).map(d=>({id:d.id,title:map.get(d.id).title,updatedAt:Number(d.data().updatedAt)||0,...(name==='history'?progress(d.data()):{}),...(name==='plays'?{count:Math.max(0,Number(d.data().count)||0)}:{})}))]));},
  async update(request){const uid=await identity(request),data=request.data||{},action=data.action;if(!valid(data.id)||!['save','unsave','record','removeHistory','play'].includes(action))throw new fail('invalid-argument','Invalid song action.');if(action==='play'){if(!/^[a-f0-9]{32}$/.test(data.eventId||''))throw new fail('invalid-argument','Invalid play event.');const map=await catalogue();if(!map.has(data.id))throw new fail('not-found','Song unavailable.');const event=col(uid,'play_events').doc(data.eventId), ref=col(uid,'plays').doc(data.id);await db.runTransaction(async tx=>{const [seen,current]=await Promise.all([tx.get(event),tx.get(ref)]);if(seen.exists)return;tx.set(event,{songId:data.id,createdAt:now()});tx.set(ref,{count:Math.max(0,Number(current.data()?.count)||0)+1,updatedAt:now()});});return {ok:true};}const view=action==='save'||action==='unsave'?'saved':'history';if(action==='save'||action==='record'){const map=await catalogue();if(!map.has(data.id))throw new fail('not-found','Song unavailable.');await col(uid,view).doc(data.id).set({updatedAt:now(),...(action==="record"?progress(data):{})},{merge:true});}else await col(uid,view).doc(data.id).delete();return {ok:true};}
 };
}
