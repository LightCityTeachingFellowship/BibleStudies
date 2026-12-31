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
// Restricted recordings follow the same cached account grant used by the member library.
function memberGrant() {
  try {
    const native = window.Capacitor?.isNativePlatform?.() || (window.androidBridge && window.Capacitor?.nativePromise) || window.LightCityAndroid?.isAndroid;
    const cached = JSON.parse(localStorage.getItem(native ? "lc-android-member-library-v1" : "lc-web-member-library-v1") || "null");
    if (!cached?.uid || !Array.isArray(cached.videos) || !(cached.at <= Date.now() && Date.now()-cached.at < 7*86400000)) return null;
    const api = window.LightCityMembers;
    if (api && (api.user?.uid !== cached.uid || !Array.isArray(api.library))) return null;
    return cached;
  } catch {return null;}
}
function readable(item) {
  if(!item?.ownerUid)return !!item;
  const grant=memberGrant();
  if(grant?.uid!==item.ownerUid)return false;
  if(item.key.startsWith("reading:"))return true;
  return grant.videos.some(row=>row.id===item.key.slice(6));
}
export const downloads = async () => (await transaction("readonly", store => store.getAll())).filter(readable);
export const getDownload = async key => {const item=await transaction("readonly",store=>store.get(key));return readable(item)?item:undefined;};
export async function clearMemberDownloads() {
  const rows=await transaction("readonly",store=>store.getAll());
  for(const row of rows.filter(item=>item.ownerUid))await transaction("readwrite",store=>store.delete(row.key));
  window.dispatchEvent(new Event("lightcity-downloads-changed"));
}
export function canDownloadAudio(id, api) {
  return /^[\w-]{11}$/.test(id) && (api?.publicLibrary?.some(row=>row.id===id) || (!!api?.user?.uid && api.library?.some(row=>row.id===id)));
}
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
const pendingDownloads = new Map();

function trackDownload(key, operation) {
  const accountKey = downloadAccountKey(key);
  if (pendingDownloads.has(accountKey)) return pendingDownloads.get(accountKey);
  const pending = Promise.resolve().then(operation).finally(() => {
    pendingDownloads.delete(accountKey);
    refreshDownloadBindings();
  });
  pendingDownloads.set(accountKey, pending);
  refreshDownloadBindings();
  return pending;
}

function downloadAccountKey(key) {
  return JSON.stringify([globalThis.LightCityMembers?.user?.uid || null, key]);
}

export function downloadSong(row) {
  return trackDownload("song:" + row.id, () => saveSongOffline(row));
}

async function saveSongOffline(row) {
  if (!/^[a-f0-9]{32}$/.test(row.id)) throw Error("Invalid song.");
  await prepareOffline();
  const {archiveRequest} = await import("/script/audio-archive-api.mjs?v=songs-1");
  const recording = await archiveRequest({id:row.id,collection:"songs"});
  if(recording.visibility==="members") throw Error("Members-only songs are available for streaming.");
  const source = new URL(recording.url);
  if (recording.collection !== "songs" || recording.id !== row.id || source.protocol !== "https:" ||
      !/^[a-f0-9]{32}\.r2\.cloudflarestorage\.com$/.test(source.hostname)) throw Error("Song unavailable.");
  const localPreview = ["localhost", "127.0.0.1"].includes(location.hostname) && location.port === "4338";
  const blob = await boundedBlob(await fetch(localPreview ? "/mock/song-download/" + row.id : source.href,{credentials:"omit"}));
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
export async function downloadReading(row, api = globalThis.LightCityMembers) {
  if (!["Article","Summary"].includes(row.kind)) throw Error("Invalid reading.");
  const url = new URL(row.url,location.origin);
  if(url.origin!==location.origin) throw Error("Invalid reading link.");
  return trackDownload("reading:" + url.pathname, () => saveReadingOffline(row, api, url));
}

async function saveReadingOffline(row, api, url) {
  const catalogue = await fetch("/study-catalog.json",{credentials:"omit"}).then(response => {
    if (!response.ok) throw Error("Cannot confirm reading access.");
    return response.json();
  });
  const matches = item => item.kind === row.kind && new URL(item.url,location.origin).pathname === url.pathname;
  const publicReading = row.visibility !== "members" && catalogue.publications?.some(item=>item.visibility!=="members" && matches(item));
  let ownerUid=null;
  if(!publicReading){
    ownerUid=api?.user?.uid;
    if(!ownerUid || !Array.isArray(api.library))throw Error("Sign in with an approved member account to download this reading.");
    const privateCatalogue=await api.getReadingActivity({view:"catalog",accountUid:ownerUid});
    const allowed=privateCatalogue?.publications?.some(item=>matches(item) || (item.kind===row.kind && catalogue.generatedSummaries?.some(generated=>item.videoIds?.includes(generated.videoId) && new URL(generated.url,location.origin).pathname===url.pathname)));
    if(!allowed)throw Error("This reading is unavailable for your account.");
  }
  await prepareOffline();
  const response = await fetch(url.href,{credentials:"omit"});
  if (!response.ok) throw Error("Reading unavailable.");
  const page = new DOMParser().parseFromString(await response.text(),"text/html");
  const body = page.querySelector("[data-study-body]");
  if(!body)throw Error("This reading cannot be saved offline.");
  const generated=body.querySelector("[data-generated-summary]");
  if(generated){
    if(!ownerUid || row.kind!=="Summary")throw Error("Member access is required.");
    const {resource}=await api.learning({id:generated.dataset.generatedSummary});
    if(resource?.kind!=="Summary" || !Array.isArray(resource.sections))throw Error("Summary unavailable.");
    const main=body.querySelector("main")||body;
    main.replaceChildren();
    const heading=page.createElement("h1");heading.textContent=resource.title||row.title;main.append(heading);
    const sections=page.createElement("ol");
    for(const section of resource.sections){
      const item=page.createElement("li");item.textContent=section.heading;
      const points=page.createElement("ol");
      for(const point of section.points||[]){const entry=page.createElement("li");entry.textContent=point;points.append(entry);}
      item.append(points);sections.append(item);
    }
    main.append(sections);
  }
  // Store the reading as structured text without scripts, private data or remote embeds.
  const blocks = Array.from(body.querySelectorAll("h1,h2,h3,h4,h5,h6,p,li,blockquote")).filter(node => !node.querySelector("h1,h2,h3,h4,h5,h6,p,li,blockquote")).map(node=>({tag:node.tagName.toLowerCase(),text:node.textContent.trim()})).filter(block=>block.text);
  if(!blocks.length) throw Error("No readable content was found.");
  // Preserve the reader's formatting without retaining active or remote content.
  const allowed = new Set(["MAIN","DIV","SECTION","H1","H2","H3","H4","H5","H6","P","UL","OL","LI","BLOCKQUOTE","STRONG","B","EM","I","U","S","BR","HR","TABLE","THEAD","TBODY","TR","TH","TD","SUP","SUB","SMALL","SPAN","PRE","CODE"]);
  function copy(node, parent) {
    if (node.nodeType === 3) { parent.append(document.createTextNode(node.textContent)); return; }
    if (node.nodeType !== 1 || ["SCRIPT","STYLE","IFRAME","OBJECT","EMBED","BUTTON","INPUT","FORM"].includes(node.tagName)) return;
    const target = allowed.has(node.tagName) ? document.createElement(node.tagName.toLowerCase()) : parent;
    if (target !== parent) parent.append(target);
    for (const child of node.childNodes) copy(child, target);
  }
  const reading = document.createElement("div");
  for (const child of (body.querySelector("main") || body).childNodes) copy(child, reading);
  if(ownerUid && (api.user?.uid!==ownerUid || !Array.isArray(api.library)))throw Error("Account access changed during download.");
  await save({key:"reading:"+url.pathname,kind:row.kind,title:row.title,url:url.pathname,blocks,html:reading.innerHTML,ownerUid,downloadedAt:Date.now()});
}

export function downloadPublicAudio(item, api) {
  return trackDownload("audio:" + item.id, () => saveAudioOffline(item, api));
}

async function saveAudioOffline(item, api) {
  if (!canDownloadAudio(item.id,api)) throw Error("Sign in with an approved account to download this teaching.");
  const publicAudio=api.publicLibrary?.some(row=>row.id===item.id);
  const ownerUid=publicAudio?null:api.user.uid;
  await prepareOffline();
  const result = await api.getAudio(item.id);
  const source = new URL(result.url);
  if (source.protocol !== "https:" || !/^[a-f0-9]{32}\.r2\.cloudflarestorage\.com$/.test(source.hostname)) throw Error("Audio unavailable.");
  const localPreview = ["localhost", "127.0.0.1"].includes(location.hostname) && location.port === "4338";
  const blob = await boundedBlob(await fetch(localPreview && publicAudio ? "/mock/audio-download/" + item.id : source.href,{credentials:"omit"}));
  if (!blob.size || !blob.type.startsWith("audio/")) throw Error("Invalid audio file.");
  let artwork;
  try {
    const response = await fetch("https://i.ytimg.com/vi/"+item.id+"/mqdefault.jpg");
    if (response.ok && response.headers.get("content-type")?.startsWith("image/")) artwork = await response.blob();
  } catch {}
  if(ownerUid && (api.user?.uid!==ownerUid || !api.library?.some(row=>row.id===item.id)))throw Error("Account access changed during download.");
  await save({key:"audio:"+item.id,kind:"Audio",title:item.title,duration:result.durationSeconds || item.durationSeconds || item.duration,blob,artwork,ownerUid,downloadedAt:Date.now()});
}

// Shared Library cards are used both in the normal tab and in the offline shell.
export async function renderOfflineLibrary({document,container,status,services,preview=false}) {
  const menuHelpers = await import("./content-menu.mjs");
  const rows = (await downloads()).sort((a,b)=>b.downloadedAt-a.downloadedAt);
  const el = (tag,text,cls) => {const n=document.createElement(tag);if(text)n.textContent=text;if(cls)n.className=cls;return n};
  const filters = el("div","","lc-v2-category-tabs"), songGrid=el("div","","lc-songs-list"), grid=el("div","","lc-hub-grid");
  filters.setAttribute("role","group");
  filters.setAttribute("aria-label","Download categories");
  songGrid.classList.add("lc-download-song-list");
  let filter="All";
  const urls=[];
  function render(){
    for(const url of urls.splice(0))URL.revokeObjectURL(url);
    songGrid.replaceChildren();
    grid.replaceChildren();
    for(const button of filters.children)button.setAttribute("aria-pressed",String(button.dataset.filter===filter));
    const visible=rows.filter(row=>filter==="All"||row.kind===filter).slice(0,preview?8:Infinity);
    status.textContent=rows.length?rows.length+(rows.length===1?" download":" downloads")+" · Available offline":"Your downloads will appear here.";
    for(const item of visible){
      const song=item.kind==="Song"&&!preview;
      const card=el("article","",song?"lc-browse-card lc-song-row":"lc-hub-resource");
      const cover=el("a","",song?"lc-song-row-art":"lc-hub-cover");
      const body=el("div","",song?"lc-browse-title-row lc-song-row-content":"lc-hub-resource-body");
      const title=el(song?"h2":"h3",item.title,song?"video-title":"");
      if(item.artwork||!item.blob){const image=el("img");image.alt="";image.src=item.artwork?URL.createObjectURL(item.artwork):"/images/share/"+item.kind.toLowerCase()+".png";if(item.artwork)urls.push(image.src);cover.append(image);}
      else{if(!song)cover.classList.add("lc-hub-song-cover");const icon=el("span","","lc-song-cover-icon");icon.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M9 18V5l12-2v13M9 8l12-2"/><ellipse cx="6" cy="18" rx="3" ry="2.5"/><ellipse cx="18" cy="16" rx="3" ry="2.5"/></svg>';cover.append(icon)}
      if(item.duration){const n=Math.floor(item.duration);cover.append(el("span",Math.floor(n/60)+":"+String(n%60).padStart(2,"0"),"lc-app-duration"));}
      const offlineHref="/v2/downloads/?open="+encodeURIComponent(item.key);
      const onlineHref = item.kind === "Song" ? "/v2/watch/?kind=archive&mode=audio&v="+encodeURIComponent(item.key.slice(5)) : item.kind === "Audio" ? "/v2/watch/?mode=audio&v="+encodeURIComponent(item.key.slice(6)) : "/v2/read/?url="+encodeURIComponent(item.url);
      const href = navigator.onLine ? onlineHref : offlineHref;
      const open=()=>{location.assign(href);};
      cover.href=href;title.onclick=open;
      const openSong = event => {
        if(event.button||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
        event.preventDefault();
        if(navigator.onLine && services?.router) void services.router.navigate(onlineHref);
        else location.assign(navigator.onLine?onlineHref:offlineHref);
      };
      cover.addEventListener("click",openSong);
      const line=el("div","","lc-hub-title-line"),link=el("a"),menu=el("details","",song?"lc-library-menu lc-hub-card-menu":"lc-hub-card-menu"),toggle=el("summary","⋮"),panel=el("div","","lc-hub-card-menu-panel");
      link.href=href;link.addEventListener("click",openSong);title.onclick=null;
      if(song){link.textContent=item.title;title.replaceChildren(link);}
      else link.append(title);
      toggle.setAttribute("aria-label","Actions for "+item.title);
      panel.setAttribute("popover","manual");
      menu.append(toggle,panel);
      if(!song)line.append(link,menu);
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
      if(item.blob)panel.insertBefore(menuButton(document,"Download to device","download",async()=>{menu.open=false;status.textContent="Preparing device download…";try{await saveFile(item.blob,item.title,item.kind==="Song"?".mp3":".m4a");status.textContent="";}catch(error){status.textContent=error.message;}}),panel.children[1]);
      const badge=el("span","✓ Downloaded","lc-offline-indicator");
      if(song){
        const meta=el("p",item.author||"LightCity","lc-song-row-meta");
        body.append(title,meta,badge);
        card.append(cover,body,menu);songGrid.append(card);
      }else{
        body.append(el("span",item.kind.toUpperCase(),"lc-hub-label"),line,badge);
        card.append(cover,body);grid.append(card);
      }
    }
    songGrid.hidden=!songGrid.children.length;
    grid.hidden=!grid.children.length;
    if(preview&&!visible.length)layout.replaceChildren(el("p","Your downloads will appear here.","lc-hub-muted"),grid);
  }
  for(const type of ["All","Song","Audio","Article","Summary"]){const button=el("button",type==="All"?type:type==="Summary"?"Summaries":type==="Audio"?"Audio":type+"s");button.dataset.filter=type;button.onclick=()=>{filter=type;render()};filters.append(button)}
  const layout=el("section","","lc-download-library");
  if(preview){
    grid.className="lc-hub-rail";
    layout.append(grid);
  }else layout.append(filters,songGrid,grid);
  container.append(layout);render();
  return ()=>{for(const url of urls)URL.revokeObjectURL(url)};
}

export async function saveFile(blob, title, extension) {
  if (globalThis.Capacitor?.getPlatform?.() === "android") {
    const file = new File([blob], (title || "LightCity") + extension, { type: blob.type });
    if (!navigator.canShare?.({ files: [file] })) throw Error("Connect to the internet to download this file to your device.");
    await navigator.share({ files: [file] });
    return;
  }
  const url=URL.createObjectURL(blob);
  const link=document.createElement("a");
  link.href=url; link.download=(title||"LightCity")+extension;
  document.body.append(link);link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
}
export async function downloadAudioToDevice(row, api) {
  const saved = await getDownload("audio:" + row.id);
  if (saved?.blob && (!navigator.onLine || globalThis.Capacitor?.getPlatform?.() !== "android")) return saveFile(saved.blob, saved.title || row.title, ".m4a");
  if (!canDownloadAudio(row.id, api)) throw Error("Sign in with an approved account to download this teaching.");
  const result = await api.getAudio(row.id, false, true);
  const url = new URL(result.url);
  if (url.protocol !== "https:" || !/^[a-f0-9]{32}\.r2\.cloudflarestorage\.com$/.test(url.hostname)) throw Error("Audio unavailable.");
  const link = document.createElement("a");
  link.href = url.href;
  link.download = (row.title || result.title || "LightCity audio") + ".m4a";
  document.body.append(link); link.click(); link.remove();
}
export async function downloadSongToDevice(row) {
  const saved=await getDownload("song:"+row.id);
  if (saved?.blob && (!navigator.onLine || globalThis.Capacitor?.getPlatform?.() !== "android")) return saveFile(saved.blob, saved.title, ".mp3");
  const {archiveRequest}=await import("/script/audio-archive-api.mjs?v=songs-1");
  const result=await archiveRequest({id:row.id,collection:"songs",download:true});
  const url = new URL(result.url);
  if (url.protocol !== "https:" || !/^[a-f0-9]{32}\.r2\.cloudflarestorage\.com$/.test(url.hostname)) throw Error("Song unavailable.");
  const link=document.createElement("a");link.href=url.href;link.download=(row.title||"LightCity")+".mp3";
  document.body.append(link);link.click();link.remove();
}
const downloadBindings = new Map();
window.addEventListener("lightcity-downloads-changed", refreshDownloadBindings);
window.addEventListener("lightcity-members-changed", refreshDownloadBindings);

function refreshDownloadBindings() {
  for (const [container, binding] of downloadBindings) {
    if (!container.isConnected) downloadBindings.delete(container);
    else void updateDownloadState(...binding).catch(()=>{});
  }
}
export async function showDownloadState(key, label, container, initialLabel="Download for offline use", { showSavedBadge = true } = {}) {
  for(const node of downloadBindings.keys())if(!node.isConnected)downloadBindings.delete(node);
  downloadBindings.set(container,[key,label,container,initialLabel,showSavedBadge]);
  return updateDownloadState(key,label,container,initialLabel,showSavedBadge);
}
async function updateDownloadState(key, label, container, initialLabel, showSavedBadge = true) {
  const binding = downloadBindings.get(container);
  const accountKey = downloadAccountKey(key);
  const pending = pendingDownloads.has(accountKey);
  const saved = pending ? null : await getDownload(key).catch(() => null);
  if (downloadBindings.get(container) !== binding || downloadAccountKey(key) !== accountKey ||
      pendingDownloads.has(accountKey) !== pending) return saved;
  if (label) {
    label.disabled = pending;
    label.querySelector("span:last-child").textContent = pending ? "Downloading…" :
      saved ? (initialLabel.startsWith("Download audio") ? "Audio downloaded for offline" : "Downloaded for offline") : initialLabel;
  }
  let badge = container.querySelector(".lc-offline-indicator");
  if (pending || (saved && showSavedBadge)) {
    if (!badge) {
      badge = container.ownerDocument.createElement("span");
      badge.className = "lc-offline-indicator";
      badge.setAttribute("role", "status");
      container.append(badge);
    }
    const text = pending ? "Downloading…" : "✓ Downloaded";
    if (badge.textContent !== text && (pending || !badge.textContent.startsWith("✓ Downloaded"))) badge.textContent = text;
  } else {
    badge?.remove();
  }
  return saved;
}

export async function openDownloaded(key) {
  const saved=await getDownload(key).catch(()=>null);
  if(!saved)return false;
  if(navigator.onLine)return false;
  location.assign("/v2/downloads/?open="+encodeURIComponent(key));
  return true;
}
