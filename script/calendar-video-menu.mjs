import { menuButton } from '/v2/src/content-menu.mjs';
const bound = new WeakSet();
export function calendarVideoMenu({document, services, event, status}) {
  if (!bound.has(document)) { bound.add(document); document.addEventListener('click', e => { for (const open of document.querySelectorAll('.lc-calendar-video-menu[open]')) if (!open.contains(e.target)) open.open=false; }); }
  const id=String(event.id||'').replace(/^video-/,'');
  if(!/^[A-Za-z0-9_-]{11}$/.test(id)) return null;
  const menu=document.createElement('details'),toggle=document.createElement('summary'),panel=document.createElement('div');
  menu.className='lc-calendar-video-menu'; toggle.textContent='⋮'; toggle.setAttribute('aria-label','More actions for '+event.title); panel.className='lc-calendar-video-options';
  const url='https://lightcityfellowship.com/Watch/?v='+encodeURIComponent(id);
  function action(label,icon,fn){panel.append(menuButton(document,label,icon,async()=>{menu.open=false;try{await fn();}catch(error){if(error?.name!=='AbortError')status.textContent=error?.message||'Unable to complete that action.';}}));}
  action('Save video for later','save',async()=>{
    if(services){const {toggleSavedVideo}=await import('/v2/src/save-video.mjs?v=app-v2-1'); const saved=await toggleSavedVideo({services,id,title:event.title});status.textContent=saved?'Saved for later.':'Removed from saved items.';}
    else {const personal=globalThis.LightCityVideos;if(!personal)throw Error('Your library is still loading. Please try again.');await personal.ready;const saved=!personal.saved(id);personal.save(id,event.title,saved);void personal.flush?.();status.textContent=saved?'Saved for later.':'Removed from saved items.';}
  });
  action('Share','share',async()=>{if(navigator.share)await navigator.share({title:event.title,url});else{await navigator.clipboard.writeText(url);status.textContent='Link copied.';}});
  action('Copy link','copy',async()=>{await navigator.clipboard.writeText(url);status.textContent='Link copied.';});
  action('Settings','settings',async()=>{if(services)services.openSettings?.();else document.getElementById('settings-open')?.click();});
  action('Save to playlist','playlist',async()=>{if(services){const hub=await services.getHub();if(!hub.canUseCollections)throw Error('Playlists are currently unavailable.');await hub.choosePlaylist({type:'media',id,mode:'video'});}else globalThis.window?.dispatchEvent(new CustomEvent('lightcity-add-to-playlist',{detail:{type:'media',id,mode:'video'}}));});
  menu.onkeydown=e=>{if(e.key==='Escape'&&menu.open){menu.open=false;toggle.focus();}};
  menu.append(toggle,panel);return menu;
}
