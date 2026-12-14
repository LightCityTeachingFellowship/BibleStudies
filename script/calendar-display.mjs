import { searchFamilyPrayers, instant } from './prayer-calendar-core.mjs';
export function calendarThumbnail(event) {
  if (event.kind === 'Video') { const id=String(event.id||'').replace(/^video-/,''); return /^[\w-]{11}$/.test(id) ? 'https://i.ytimg.com/vi/'+id+'/mqdefault.jpg' : ''; }
  if (event.kind === 'Article' || event.kind === 'Summary') return '/images/share/'+event.kind.toLowerCase()+'.png';
  return '';
}
// The preview uses the real signed-in calendar but does not modify the live backend.
export function previewCalendar(payload, hostname) {
  if (!['localhost','127.0.0.1'].includes(hostname) || !payload?.prayer) return payload;
  const times=payload.prayer.settings?.times || {};
  return {...payload,events:(payload.events||[]).map(e=>e.historical&&!e.startAt&&times[e.group]?{...e,startAt:instant(e.date,times[e.group]),timeEstimated:true}:e)};
}
export function previewFamilySearch(query,payload,hostname) {
  return ['localhost','127.0.0.1'].includes(hostname)&&payload?.prayer ? searchFamilyPrayers(query) : [];
}
