// A DOM audio element remains the presentation surface; Android owns playback.
export async function connectNativeAudio(audio, plugin) {
 let state={position:0,duration:0,playing:false,volume:1,rate:1,readyState:0};let boundId='',metadata=false,queueActive=false,trackChanged=null;
 const emit=type=>audio.dispatchEvent(new Event(type));
 const update=next=>{if (queueActive && next.videoId && next.videoId !== boundId) {
   boundId = next.videoId;
   metadata = false;
   trackChanged?.(boundId);
  } else if (boundId && next.videoId && next.videoId !== boundId) return;if(next.error)audio.dispatchEvent(new CustomEvent('nativeerror',{detail:next.error}));state={...state,...next};if(state.readyState>=1&&!metadata){metadata=true;emit('loadedmetadata');emit('canplay');}for(const name of ['timeupdate','durationchange','volumechange'])emit(name);if(next.ended)emit('ended');};
 const listener=await plugin.addListener('state',update);
 const command=(name,options={})=>plugin[name](options).catch(error=>{audio.dispatchEvent(new CustomEvent('nativeerror',{detail:error.message}));});
 const ranges=()=>({length:state.duration>0?1:0,start:()=>0,end:()=>state.duration});
 const properties={
  currentTime:{get:()=>state.position,set:value=>{state.position=value;void command('seek',{seconds:value});}},
  readyState:{get:()=>state.readyState},networkState:{get:()=>state.readyState?1:2},error:{get:()=>null},seekable:{get:ranges},buffered:{get:ranges},
  duration:{get:()=>state.duration},paused:{get:()=>!state.playing},ended:{get:()=>!!state.ended},
  volume:{get:()=>state.volume,set:value=>{state.volume=value;void command('volume',{value});}},
  muted:{get:()=>state.volume===0,set:value=>{if(value)void command('volume',{value:0});else if(state.volume===0)void command('volume',{value:1});}},
  playbackRate:{get:()=>state.rate,set:value=>{void command('rate',{value});}}
 };
 for(const property of Object.values(properties))property.configurable=true;
 Object.defineProperties(audio,properties);
 const originalPreload=audio.preload;
 audio.preload='none'; audio.load=()=>{};
 audio.play=async()=>{await plugin.play();state.playing=true;emit('play');};
 audio.pause=()=>{if(!boundId)return;void command('pause');state.playing=false;emit('pause');};
 return {
 async loadOfflineQueue(rows, index, options, onTrackChange) {
  for (const row of rows) {
   const {ready} = await plugin.hasOfflineSong({id:row.id,size:row.blob.size});
   if (ready) continue;
   const chunkSize = 256 * 1024;
   for (let offset = 0; offset < row.blob.size; offset += chunkSize) {
    const bytes = new Uint8Array(await row.blob.slice(offset,offset+chunkSize).arrayBuffer());
    let binary = "";
    for (let start = 0; start < bytes.length; start += 8192)
     binary += String.fromCharCode(...bytes.subarray(start,start+8192));
    await plugin.writeOfflineSong({id:row.id,data:btoa(binary),first:offset===0,last:offset+chunkSize>=row.blob.size});
   }
  }
  boundId = rows[index].id;
  metadata = false;
  state.readyState = 0;
  trackChanged = onTrackChange;
  queueActive = true;
  await plugin.loadOfflineQueue({songs:rows.map(({id,title,author})=>({id,title,author})),index,...options});
  update(await plugin.state());
 },
 setOfflineQueueOptions: options => command('offlineQueueOptions',options),
 moveOfflineQueue: direction => command('moveOfflineQueue',{direction}),
 async load(item){queueActive=false;trackChanged=null;boundId=item.videoId||'';metadata=false;state.readyState=0;await plugin.load(item);update(await plugin.state());if(state.readyState>=1)emit('loadedmetadata');},async restore(){const snapshot=await plugin.state();boundId=snapshot.videoId||'';update(snapshot);return snapshot;},stop:()=>plugin.stop(),dispose:()=>listener.remove(),async detach(){await listener.remove();for(const name of Object.keys(properties))delete audio[name];for(const name of ['load','play','pause'])delete audio[name];audio.preload=originalPreload;}};
}
