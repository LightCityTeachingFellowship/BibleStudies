import {randomUUID} from 'node:crypto';
import {canonicalVideo} from './learning-core.mjs';

// Visibility must be resolved from the current library, never from a saved draft.
export function clipAccess(clip, videos) {
 const visibility=canonicalVideo(videos,clip.videoId)?.visibility;
 return visibility==='public'||visibility==='members'?visibility:null;
}

export function validateClipDraft(input, {id=randomUUID(), now=Date.now()}={}) {
 const videoId=String(input?.videoId||''), title=String(input?.title||'').trim();
 const start=Number(input?.start), end=Number(input?.end);
 if(!/^[\w-]{11}$/.test(videoId)||!title||title.length>120||!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||end<=start||end>172800||end-start>180)
  throw new Error('Choose a title and valid clip times (up to three minutes).');
 return {id,videoId,title,start,end,reason:String(input.reason||'').trim().slice(0,400),state:'draft',createdAt:now,updatedAt:now};
}

export function visibleClips(clips, videos, isMember=false) {
 return clips.filter(clip=>clip.state==='published'&&(clipAccess(clip,videos)==='public'||(isMember&&clipAccess(clip,videos)==='members')));
}
