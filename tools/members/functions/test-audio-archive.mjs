import assert from 'node:assert/strict';
import {createAudioArchive,archiveFilename} from './audio-archive.mjs';
class Failure extends Error{constructor(code,message){super(message);this.code=code;}}
const id='a'.repeat(32),commands=[];let time=1000;
class Client{async send(command){commands.push(command.input);if(command.input.Key==='songs/catalog.json'){const e=Error();e.$metadata={httpStatusCode:404};throw e;}return {Body:{transformToString:async()=>JSON.stringify({recordings:[{id,title:'A message / question?',group:'Fellowship Days',durationSeconds:3600,secret:'never expose',objectKey:'untrusted'}]})}};}destroy(){}}
let signed;
const api=createAudioArchive(()=>({accountId:'b'.repeat(32),bucket:'lightcity-audio',accessKeyId:'test',secretAccessKey:'test'}),Failure,{Client,now:()=>time,sign:async(client,command)=>{signed=command.input;return 'https://example.com/signed';}});
const list=await api({data:{}});assert.equal(list.recordings.length,1);assert.equal(list.recordings[0].secret,undefined);assert.equal(list.recordings[0].objectKey,undefined);assert.equal(list.recordings[0].url,undefined);
await assert.rejects(api({data:{id:'../private'}}),e=>e.code==='invalid-argument');
await assert.rejects(api({data:{id:'c'.repeat(32)}}),e=>e.code==='not-found');
const result=await api({data:{id,download:true,objectKey:'private.json'}});assert.equal(result.url,'https://example.com/signed');assert.equal(signed.Key,'archive/'+id+'.mp3');assert.equal(signed.ResponseContentType,'audio/mpeg');assert.match(signed.ResponseContentDisposition,/A%20message/);assert.equal(commands.length,2);
assert.equal(archiveFilename('../a?'),'.. a.mp3');time+=31000;await api({data:{}});assert.equal(commands.length,3);
console.log('PASS: public metadata only, unsafe/unknown IDs rejected, strict object keys, MP3 downloads and catalogue cache expiry.');


const publicId="d".repeat(32), memberId="e".repeat(32), hiddenId="f".repeat(32);
let catalog={recordings:[{id:publicId,title:"Public song",durationSeconds:60},{id:memberId,title:"Member song",durationSeconds:60,visibility:"members"},{id:hiddenId,title:"Hidden song",durationSeconds:60,hidden:true}]};
class SongsClient {
  async send(command) {
    if(command.input.Body){catalog=JSON.parse(command.input.Body);return {}}
    return {ETag:'"one"',Body:{transformToString:async()=>JSON.stringify(command.input.Key==="songs/catalog.json"?catalog:{recordings:[]})}};
  }
  destroy(){}
}
const songsApi=createAudioArchive(()=>({accountId:"b".repeat(32),bucket:"audio"}),Failure,{
 Client:SongsClient,sign:async()=>"https://example.com/signed",
 requireMember:async request=>{if(request.auth?.uid!=="member")throw new Failure("permission-denied","Members only")},
 requireAdmin:async request=>{if(request.auth?.uid!=="admin")throw new Failure("permission-denied","Admin only")}
});
const publicSongs=await songsApi({data:{collection:"songs"}});
assert.deepEqual(publicSongs.recordings.map(row=>row.id),[publicId]);
await assert.rejects(songsApi({data:{collection:"songs",includeMembers:true}}),e=>e.code==="permission-denied");
await assert.rejects(songsApi({data:{id:memberId}}),e=>e.code==="permission-denied");
const member={uid:"member"};
assert.deepEqual((await songsApi({auth:member,data:{collection:"songs",includeMembers:true}})).recordings.map(row=>row.id),[publicId,memberId]);
assert.ok((await songsApi({auth:member,data:{id:memberId,collection:"songs"}})).url);
await assert.rejects(songsApi({auth:member,data:{id:memberId,download:true}}),e=>e.code==="permission-denied");
const change={action:"change-access",id:publicId,expectedVisibility:"public",visibility:"members"};
await assert.rejects(songsApi({auth:member,data:change}),e=>e.code==="permission-denied");
await songsApi({auth:{uid:"admin"},data:change});
assert.equal((await songsApi({data:{collection:"songs"}})).recordings.length,0);
await assert.rejects(songsApi({data:{id:publicId}}),e=>e.code==="permission-denied");
console.log("PASS: public/member catalogue separation, authenticated playback, admin-only access changes");
