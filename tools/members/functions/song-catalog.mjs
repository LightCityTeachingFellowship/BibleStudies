const endpoint = 'https://us-central1-perceptive-zoo-424115-j6.cloudfunctions.net/getChurchAudioArchive';
let cache, until=0, pending;
export async function getSongs() {
 if (cache && Date.now()<until) return cache;
 if (!pending) pending=(async()=>{ const response=await fetch(endpoint,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({data:{collection:'songs'}}),signal:AbortSignal.timeout(12000)}); if(!response.ok) throw Error('Songs unavailable');const data=(await response.json()).result;if(data?.collection!=='songs'||!Array.isArray(data.recordings))throw Error('Invalid song catalogue');return data.recordings.filter(r=>/^[a-f0-9]{32}$/.test(r.id)&&typeof r.title==='string').map(r=>({id:r.id,title:r.title.slice(0,300)}));})().then(rows=>{cache=rows;until=Date.now()+60000;return rows;}).finally(()=>pending=null);
 return pending;
}
