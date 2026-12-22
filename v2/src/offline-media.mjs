import { mountAudioControls } from "/script/audio-controls.mjs?v=song-transport-1";
import { getDownload } from "./offline-library.mjs?v=6";

// The same audio presentation stays mounted when connectivity changes.
export async function createDownloadedAudio({ document, mount, item, startSeconds = null, onPlaybackChange = () => {} }) {
  const viewport = document.createElement("div"), panel = document.createElement("div"), audio = document.createElement("audio");
  viewport.className = "lc-shared-player-viewport lc-media-viewport lc-audio-mode";
  panel.className = "lc-inline-audio";
  const kind = document.createElement("p"), title = document.createElement("p"), badge = document.createElement("p");
  kind.className = "lc-inline-kind"; kind.textContent = "♫ AUDIO";
  title.className = "lc-inline-title"; title.textContent = item.title;
  badge.className = "lc-offline-indicator"; badge.textContent = "✓ Downloaded · Available offline";
  audio.preload = "metadata"; panel.append(kind, title, audio, badge); viewport.append(panel); mount.append(viewport);
  const source = URL.createObjectURL(item.blob), art = item.artwork ? URL.createObjectURL(item.artwork) : null;
  const release = mountAudioControls(audio, {title:item.title, offlineSaved:true, checkOfflineSaved:()=>getDownload(item.key), downloadOffline:async()=>{const module=await import("./offline-library.mjs?v=6");await module.downloadPublicAudio({id:item.key.slice(6),title:item.title},globalThis.LightCityMembers);}});
  const syncBadge=()=>getDownload(item.key).then(saved=>{badge.hidden=!saved;}).catch(()=>{});
  document.defaultView.addEventListener("lightcity-downloads-changed",syncBadge);
  if (art) panel.style.setProperty("--lc-audio-art", `url("${art}")`);
  const speed = document.createElement("select"); speed.setAttribute("aria-label","Audio playback speed");
  for (const rate of [0.5,0.75,1,1.25,1.5,2]) {const option=document.createElement("option");option.value=rate;option.textContent=rate+"×";option.selected=rate===1;speed.append(option);}
  speed.onchange=()=>{audio.playbackRate=Number(speed.value);}; panel.append(speed);
  const positionKey = "lc-offline-position:"+item.key;
  let lastSave = 0;
  const remember = event => { if(event?.type==="timeupdate" && Date.now()-lastSave<5000)return; if(audio.readyState && Number.isFinite(audio.currentTime))try{localStorage.setItem(positionKey,String(audio.currentTime));lastSave=Date.now();}catch{} };
  audio.addEventListener("loadedmetadata",()=>{const seconds=startSeconds??Number(localStorage.getItem(positionKey));if(seconds>0&&seconds<audio.duration-2)audio.currentTime=seconds;},{once:true});
  for(const event of ["pause","timeupdate","ended"])audio.addEventListener(event,remember);
  for(const event of ["play","pause"])audio.addEventListener(event,onPlaybackChange);
  audio.src=source;
  void audio.play().catch(()=>{});
  return {localAudio:true,isPlaying:()=>!audio.paused,toggle:()=>audio.paused?audio.play():audio.pause(),seek:seconds=>{audio.currentTime=seconds;},dispose(){remember();audio.pause();document.defaultView.removeEventListener("lightcity-downloads-changed",syncBadge);release();viewport.remove();URL.revokeObjectURL(source);if(art)URL.revokeObjectURL(art);}};
}

export function renderDownloadedReading(document, container, item) {
  const article=document.createElement("article");article.className="lc-offline-reading reading-column";
  const title=document.createElement("h1");title.textContent=item.title;
  const badge=document.createElement("p");badge.className="lc-offline-indicator";badge.textContent="✓ Downloaded · Available offline";
  const body=document.createElement("main");body.setAttribute("data-study-body","");
  // New downloads include sanitized formatting; old downloads still have text blocks.
  if(item.html) {
    const parsed=new DOMParser().parseFromString(item.html,"text/html");
    for(const node of parsed.body.querySelectorAll("script,style,iframe,object,embed,form,svg,math,link,meta"))node.remove();
    for(const node of parsed.body.querySelectorAll("*"))for(const attribute of [...node.attributes])node.removeAttribute(attribute.name);
    body.append(...parsed.body.childNodes);
  }
  else for(const block of item.blocks||[]){const node=document.createElement(/^(h[1-6]|p|li|blockquote)$/.test(block.tag)?block.tag:"p");node.textContent=block.text;body.append(node);}
  if(body.firstElementChild?.tagName==="H1" && body.firstElementChild.textContent.trim()===item.title.trim())body.firstElementChild.remove();
  article.append(title,badge,body);container.replaceChildren(article);
}
