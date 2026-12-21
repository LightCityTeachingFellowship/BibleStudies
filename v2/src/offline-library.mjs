// Public downloads are stored on this device in IndexedDB.
const DB = "lightcity-offline-v1";
const STORE = "downloads";
const MAX_BYTES = 512 * 1024 * 1024;
function database() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: "key" });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
async function transaction(mode, action) {
  const db = await database();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const request = action(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = tx.onerror = () => reject(tx.error || request.error);
    });
  } finally { db.close(); }
}
export const downloads = () => transaction("readonly", store => store.getAll());
export const getDownload = key => transaction("readonly", store => store.get(key));
export async function removeDownload(key) {
  await transaction("readwrite", store => store.delete(key));
  window.dispatchEvent(new Event("lightcity-downloads-changed"));
}
async function save(item) {
  await transaction("readwrite", store => store.put(item));
  try { await navigator.storage?.persist?.(); } catch {}
  window.dispatchEvent(new Event("lightcity-downloads-changed"));
}
async function prepareOffline() {
  if (window.Capacitor?.isNativePlatform?.() || (window.androidBridge && window.Capacitor?.nativePromise)) return;
  if (!navigator.serviceWorker) throw Error("Offline storage is unavailable in this browser.");
  const registration = await navigator.serviceWorker.register("/service-worker.js");
  await registration.update().catch(() => {});
  const worker = registration.active || (await navigator.serviceWorker.ready).active;
  if (!worker) throw Error("Offline support is still starting. Try again.");
  await new Promise((resolve, reject) => {
    const channel = new MessageChannel();
    const timer = setTimeout(() => { channel.port1.close(); reject(Error("Offline setup timed out.")); }, 30000);
    channel.port1.onmessage = ({data}) => {
      clearTimeout(timer);
      channel.port1.close();
      if (data?.ok) resolve(); else reject(Error("Could not prepare the offline library."));
    };
    worker.postMessage({type:"lightcity-prepare-downloads"}, [channel.port2]);
  });
}
async function boundedBlob(response) {
  if (!response.ok) throw Error("Download failed.");
  if (Number(response.headers.get("content-length")) > MAX_BYTES) throw Error("This recording is too large for offline storage.");
  const storage = await navigator.storage?.estimate?.().catch(() => null);
  const length = Number(response.headers.get("content-length"));
  if (storage && length && storage.quota - storage.usage < length) throw Error("Not enough device storage for this recording.");
  const reader = response.body.getReader(), chunks = [];
  let size = 0;
  try {
    while (true) {
      const {done,value} = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BYTES) throw Error("This recording is too large for offline storage.");
      chunks.push(value);
    }
  } catch (error) { await reader.cancel(); throw error; }
  return new Blob(chunks,{type:response.headers.get("content-type") || "audio/mpeg"});
}
export async function downloadSong(row) {
  if (!/^[a-f0-9]{32}$/.test(row.id)) throw Error("Invalid song.");
  await prepareOffline();
  const {archiveRequest} = await import("/script/audio-archive-api.mjs?v=song-access-1");
  const recording = await archiveRequest({id:row.id,collection:"songs"});
  if(recording.visibility==="members") throw Error("Members-only songs are available for streaming.");
  const source = new URL(recording.url);
  if (recording.collection !== "songs" || recording.id !== row.id || source.protocol !== "https:" ||
      !/^[a-f0-9]{32}\.r2\.cloudflarestorage\.com$/.test(source.hostname)) throw Error("Song unavailable.");
  const blob = await boundedBlob(await fetch(source.href,{credentials:"omit"}));
  if (!blob.size || !blob.type.startsWith("audio/")) throw Error("Invalid audio file.");
  let artwork;
  try {
    const imageUrl = new URL(recording.artworkUrl || row.artworkUrl);
    if (imageUrl.protocol === "https:" && /^[a-f0-9]{32}\.r2\.cloudflarestorage\.com$/.test(imageUrl.hostname)) {
      const response = await fetch(imageUrl.href,{credentials:"omit"});
      if (response.ok && response.headers.get("content-type")?.startsWith("image/")) artwork = await response.blob();
    }
  } catch {}
  await save({key:"song:"+row.id,kind:"Song",title:recording.title||row.title,author:recording.author||row.author,duration:recording.durationSeconds||row.durationSeconds,blob,artwork,downloadedAt:Date.now()});
}
export async function downloadReading(row) {
  if (row.visibility === "members" || !["Article","Summary"].includes(row.kind)) throw Error("Only public readings can be downloaded.");
  const url = new URL(row.url,location.origin);
  if(url.origin!==location.origin) throw Error("Invalid reading link.");
  await prepareOffline();
  const catalogue = await fetch("/study-catalog.json",{credentials:"omit"}).then(response => {
    if (!response.ok) throw Error("Cannot confirm public access.");
    return response.json();
  });
  if (!catalogue.publications?.some(item => item.kind === row.kind && new URL(item.url,location.origin).pathname === url.pathname))
    throw Error("This reading is not public.");
  const response = await fetch(url.href,{credentials:"omit"});
  if (!response.ok) throw Error("Reading unavailable.");
  const page = new DOMParser().parseFromString(await response.text(),"text/html");
  const body = page.querySelector("[data-study-body]");
  if(!body || body.querySelector("[data-generated-summary]")) throw Error("This reading cannot be saved offline.");
  // Store the reading as structured text without scripts, private data or remote embeds.
  const blocks = Array.from(body.querySelectorAll("h1,h2,h3,h4,h5,h6,p,li,blockquote")).filter(node => !node.querySelector("h1,h2,h3,h4,h5,h6,p,li,blockquote")).map(node=>({tag:node.tagName.toLowerCase(),text:node.textContent.trim()})).filter(block=>block.text);
  if(!blocks.length) throw Error("No readable content was found.");
  await save({key:"reading:"+url.pathname,kind:row.kind,title:row.title,url:url.pathname,blocks,downloadedAt:Date.now()});
}

export async function downloadPublicAudio(item, api) {
  if (!/^[\w-]{11}$/.test(item.id) || !api.publicLibrary?.some(row => row.id === item.id))
    throw Error("Only public recordings can be downloaded.");
  await prepareOffline();
  const result = await api.getAudio(item.id);
  const source = new URL(result.url);
  if (source.protocol !== "https:" || !/^[a-f0-9]{32}\.r2\.cloudflarestorage\.com$/.test(source.hostname)) throw Error("Audio unavailable.");
  const blob = await boundedBlob(await fetch(source.href,{credentials:"omit"}));
  if (!blob.size || !blob.type.startsWith("audio/")) throw Error("Invalid audio file.");
  await save({key:"audio:"+item.id,kind:"Audio",title:item.title,duration:result.durationSeconds || item.durationSeconds || item.duration,blob,downloadedAt:Date.now()});
}

// Shared Library cards are used both in the normal tab and in the offline shell.
export async function renderOfflineLibrary({document,container,status,services}) {
  const menuHelpers = await import("./content-menu.mjs");
  const rows = (await downloads()).sort((a,b)=>b.downloadedAt-a.downloadedAt);
  const el = (tag,text,cls) => {const n=document.createElement(tag);if(text)n.textContent=text;if(cls)n.className=cls;return n};
  const filters = el("div","","lc-hub-filters"), grid=el("div","","lc-hub-grid");
  let filter="All";
  const urls=[];
  function render(){
    for(const url of urls.splice(0))URL.revokeObjectURL(url);
    grid.replaceChildren();
    for(const button of filters.children)button.setAttribute("aria-pressed",String(button.dataset.filter===filter));
    const visible=rows.filter(row=>filter==="All"||row.kind===filter);
    status.textContent=rows.length?rows.length+(rows.length===1?" download":" downloads")+" · Available offline":"Your downloads will appear here.";
    for(const item of visible){
      const card=el("article","","lc-hub-resource"),cover=el("a","","lc-hub-cover"),body=el("div","","lc-hub-resource-body"),title=el("h3",item.title);
      if(item.artwork||!item.blob){const image=el("img");image.alt="";image.src=item.artwork?URL.createObjectURL(item.artwork):"/images/share/"+item.kind.toLowerCase()+".png";if(item.artwork)urls.push(image.src);cover.append(image);}
      else{cover.classList.add("lc-hub-song-cover");const icon=el("span","","lc-song-cover-icon");icon.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M9 18V5l12-2v13M9 8l12-2"/><ellipse cx="6" cy="18" rx="3" ry="2.5"/><ellipse cx="18" cy="16" rx="3" ry="2.5"/></svg>';cover.append(icon)}
      if(item.duration){const n=Math.floor(item.duration);cover.append(el("span",Math.floor(n/60)+":"+String(n%60).padStart(2,"0"),"lc-app-duration"));}
      const offlineHref="/v2/downloads/?open="+encodeURIComponent(item.key);
      const href = offlineHref;
      const open=()=>{location.assign(href);};
      cover.href=href;title.onclick=open;
      const line=el("div","","lc-hub-title-line"),link=el("a"),menu=el("details","","lc-hub-card-menu"),toggle=el("summary","⋮"),panel=el("div","","lc-hub-card-menu-panel");
      link.href=href;title.onclick=null;link.append(title);
      toggle.setAttribute("aria-label","Actions for "+item.title);
      panel.setAttribute("popover","manual");
      menu.append(toggle,panel);line.append(link,menu);
      menu.addEventListener("toggle",()=>{
        if(!menu.open){if(panel.matches(":popover-open"))panel.hidePopover();return;}
        if(!menu.isConnected)return;
        panel.showPopover();
        const anchor=toggle.getBoundingClientRect(),gap=8,width=panel.offsetWidth;
        const below=innerHeight-anchor.bottom-gap,above=anchor.top-gap;
        const upward=panel.scrollHeight>below&&above>below;
        panel.style.maxHeight=Math.max(48,(upward?above:below)-gap)+"px";
        panel.style.left=Math.max(gap,Math.min(anchor.right-width,innerWidth-width-gap))+"px";
        panel.style.top=Math.max(gap,upward?anchor.top-panel.offsetHeight-gap:anchor.bottom+gap)+"px";
      });
      const {menuButton}=menuHelpers;
      panel.append(menuButton(document,"Downloaded for offline","offline",()=>{menu.open=false}),menuButton(document,"Remove download","remove",async()=>{menu.open=false;await removeDownload(item.key);rows.splice(rows.indexOf(item),1);render()}));
      if(item.blob)panel.insertBefore(menuButton(document,"Download to device","download",()=>{menu.open=false;saveFile(item.blob,item.title,item.kind==="Song"?".mp3":".m4a")}),panel.children[1]);
      body.append(el("span",item.kind.toUpperCase(),"lc-hub-label"),line,el("p","✓ Downloaded · Available offline","lc-offline-indicator"));
      card.append(cover,body);grid.append(card);
    }
  }
  for(const type of ["All","Song","Audio","Article","Summary"]){const button=el("button",type==="All"?type:type==="Summary"?"Summaries":type==="Audio"?"Audio":type+"s");button.dataset.filter=type;button.onclick=()=>{filter=type;render()};filters.append(button)}
  container.append(filters,grid);render();
  return ()=>{for(const url of urls)URL.revokeObjectURL(url)};
}

export function saveFile(blob, title, extension) {
  const url=URL.createObjectURL(blob);
  const link=document.createElement("a");
  link.href=url; link.download=(title||"LightCity")+extension;
  document.body.append(link);link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
}
export async function downloadSongToDevice(row) {
  const saved=await getDownload("song:"+row.id);
  if(saved?.blob){saveFile(saved.blob,saved.title,".mp3");return;}
  const {archiveRequest}=await import("/script/audio-archive-api.mjs?v=song-access-1");
  const result=await archiveRequest({id:row.id,collection:"songs",download:true});
  const link=document.createElement("a");link.href=result.url;link.download=(row.title||"LightCity")+".mp3";
  document.body.append(link);link.click();link.remove();
}
const downloadBindings = new Map();
window.addEventListener("lightcity-downloads-changed", () => {
  for (const [container, binding] of downloadBindings) {
    if (!container.isConnected) downloadBindings.delete(container);
    else void updateDownloadState(...binding).catch(()=>{});
  }
});
export async function showDownloadState(key, label, container, initialLabel="Download for offline use") {
  for(const node of downloadBindings.keys())if(!node.isConnected)downloadBindings.delete(node);
  downloadBindings.set(container,[key,label,container,initialLabel]);
  return updateDownloadState(key,label,container,initialLabel);
}
async function updateDownloadState(key, label, container, initialLabel) {
  const saved=await getDownload(key);
  if(!container.isConnected || downloadBindings.get(container)?.[0]!==key)return saved;
  if(label)label.querySelector("span:last-child").textContent=saved?"Downloaded for offline":initialLabel;
  let badge=container.querySelector(".lc-offline-indicator");
  if(saved&&!badge){badge=document.createElement("span");badge.className="lc-offline-indicator";badge.textContent="✓ Downloaded";container.append(badge)}
  if(!saved)badge?.remove();
  return saved;
}

export async function openDownloaded(key) {
  const saved=await getDownload(key).catch(()=>null);
  if(!saved)return false;
  location.assign("/v2/downloads/?open="+encodeURIComponent(key));
  return true;
}
