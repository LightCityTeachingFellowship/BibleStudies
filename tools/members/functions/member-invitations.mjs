import {randomBytes,createHash} from 'node:crypto';
import {requireStudioAdmin} from './studio-publishing.mjs';
import {mergeStudioVideos} from './direct-library.mjs';
export function createMemberInvitations(deps){
 const {db,auth,fail,now=Date.now}=deps,hash=s=>createHash('sha256').update(s).digest('hex');
 return {
  async manage(request){const uid=await requireStudioAdmin(request,deps),data=request.data||{},base='churchStudioPublications/member-invitations/links/';
   if(data.action==='create'){const days=Number(data.days||7),maxUses=Number(data.maxUses||10);if(!Number.isInteger(maxUses)||maxUses<1||maxUses>50)throw new fail('invalid-argument','Choose between 1 and 50 household members.');if(![1,7,30].includes(days))throw new fail('invalid-argument','Choose 1, 7 or 30 days.');const token=randomBytes(32).toString('hex'),id=hash(token),expiresAt=now()+days*86400000;await db.doc(base+id).set({createdBy:uid,createdAt:now(),expiresAt,maxUses,usedBy:[],revoked:false});return {id,expiresAt,url:'https://lightcityfellowship.com/members/#invite='+token};}
   if(data.action==='revoke'&&/^[a-f0-9]{64}$/.test(data.id||'')){const ref=db.doc(base+data.id);if(!(await ref.get()).exists)throw new fail('not-found','Invitation not found.');await ref.set({revoked:true},{merge:true});return {ok:true};}
   throw new fail('invalid-argument','Choose an invitation action.');
  },
  async redeem(request){const uid=request.auth?.uid,token=request.data?.invitation;if(!uid)throw new fail('unauthenticated','Please choose your Google account first.');if(!/^[a-f0-9]{64}$/.test(token||''))throw new fail('invalid-argument','This invitation link is incomplete.');const user=await auth.getUser(uid);if(user.disabled||!user.emailVerified||!user.providerData?.some(p=>p.providerId==='google.com'))throw new fail('permission-denied','Use your verified Google account to join.');
   const invitation=db.doc('churchStudioPublications/member-invitations/links/'+hash(token)),member=db.doc('churchMembers/'+uid);
   await db.runTransaction(async tx=>{const [link,approval]=await Promise.all([tx.get(invitation),tx.get(member)]),row=link.data();if(approval.exists){if(approval.data().active!==true)throw new fail('permission-denied','Please contact the church to restore access.');return;}if(!row||row.revoked||row.expiresAt<=now()||(Array.isArray(row.usedBy)?row.usedBy.length:row.usedBy?1:0)>=(row.maxUses||1))throw new fail('permission-denied','This invitation has expired or has already been used. Please ask for a new link.');tx.set(member,{active:true,joinedAt:now(),invitedBy:row.createdBy});tx.set(invitation,{usedBy:[...(Array.isArray(row.usedBy)?row.usedBy:[]),uid],usedAt:now()},{merge:true});});return {ok:true};
  },
  async retryPublication(request){
   await requireStudioAdmin(request,deps);
   const id=request.data?.videoId;
   if(!/^[\w-]{11}$/.test(id||''))throw new fail('invalid-argument','Choose a pending video.');
   const refs=['current','desired','studio'].map(name=>db.doc('churchVideoLibrary/'+name));
   const requestedAt=await db.runTransaction(async tx=>{
    const [current,desired,snapshot,publication]=await Promise.all([...refs.map(ref=>tx.get(ref)),tx.get(db.doc('churchStudioPublications/'+id))]);
    const published=current.data()?.videos,studio=snapshot.data()||{};
    if(!Array.isArray(published))throw new fail('unavailable','The library could not be checked. Refresh Studio and try again.');
    const source=mergeStudioVideos(desired.data()?.videos||published,studio,{pending:true});
    const candidate=source.find(v=>v.id===id&&['public','members','shared'].includes(v.visibility));
    if(publication.data()?.state==='removed'||published.some(v=>v.id===id)||!candidate)
     throw new fail('failed-precondition','This video is not waiting for publication. Refresh Studio.');
    const at=now(),retryRequests={...studio.retryRequests,[id]:at};
    tx.set(refs[2],{retryRequests},{merge:true});
    return at;
   });
   return {ok:true,requestedAt};
  },
  async sharedVideo(request){const id=request.data?.videoId;if(!/^[\w-]{11}$/.test(id||''))throw new fail('invalid-argument','Choose a video.');const videos=(await db.doc('churchVideoLibrary/current').get()).data()?.videos;if(!Array.isArray(videos))throw new fail('unavailable','Please try again shortly.');const row=videos.find(v=>v.id===id)||videos.find(v=>v.replaces?.includes(id));if(!row||!['public','members'].includes(row.visibility))throw new fail('not-found','This video is no longer available.');return {video:{id:row.id,title:row.title||'LightCity video'}};}
 };
}
