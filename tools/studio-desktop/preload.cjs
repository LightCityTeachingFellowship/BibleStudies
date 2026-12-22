const {contextBridge,ipcRenderer}=require('electron');
// The document's origin can still be opaque during a sandboxed preload.
// Main-process IPC checks the final production URL and rejects child frames.
if(process.isMainFrame){
 const subscribe=(channel,fn)=>{if(typeof fn!=='function')return()=>{};const listener=(_event,value)=>fn(value);ipcRenderer.on(channel,listener);return()=>ipcRenderer.removeListener(channel,listener);};
 contextBridge.exposeInMainWorld('LightCityDesktop',Object.freeze({
  connectCaptions:()=>ipcRenderer.invoke('studio:caption-connect'),fetchCaptions:id=>ipcRenderer.invoke('studio:caption-fetch',id),disconnectCaptions:()=>ipcRenderer.invoke('studio:caption-disconnect'),
  version:'0.1.12',connectYouTube:()=>ipcRenderer.invoke('studio:youtube-connect'),disconnectYouTube:()=>ipcRenderer.invoke('studio:youtube-disconnect'),getLiveBroadcast:()=>ipcRenderer.invoke('studio:live-broadcast'),connect:()=>ipcRenderer.invoke('studio:connect'),
  getSongUpload:()=>ipcRenderer.invoke('studio:songs-status'),
  configureSongUpload:()=>ipcRenderer.invoke('studio:songs-configure'),
  uploadSongs:()=>ipcRenderer.invoke('studio:songs-upload'),
  uploadSongsFromFolder:()=>ipcRenderer.invoke('studio:songs-upload-other'),
  listSongs:()=>ipcRenderer.invoke('studio:songs-list'),
  renameSong:(id,title)=>ipcRenderer.invoke('studio:songs-rename',id,title),
  setSongAuthor:(id,author)=>ipcRenderer.invoke('studio:songs-author',id,author),
  setSongArtwork:id=>ipcRenderer.invoke('studio:songs-artwork',id),
  setSongVisible:(id,visible)=>ipcRenderer.invoke('studio:songs-visibility',id,visible),
  getArchiveUpload:()=>ipcRenderer.invoke('studio:archive-status'),
  configureArchiveUpload:()=>ipcRenderer.invoke('studio:archive-configure'),
  resumeArchiveUpload:()=>ipcRenderer.invoke('studio:archive-resume'),
  syncReports:data=>ipcRenderer.invoke('studio:reports',data),
  linkReady:data=>ipcRenderer.invoke('studio:ready',data),
  acknowledgeResult:data=>ipcRenderer.invoke('studio:handled-result',data),
  showAlerts:()=>ipcRenderer.invoke('studio:show-alerts'),
  openSettings:()=>ipcRenderer.invoke('studio:settings'),
  onConnectionCode:fn=>subscribe('studio:connection-code',fn),
  onHandle:fn=>subscribe('studio:handle-report',fn),
  onSettingsChanged:fn=>subscribe('studio:settings-changed',fn)
 }));
}
