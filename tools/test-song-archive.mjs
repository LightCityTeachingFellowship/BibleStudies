import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
const source = (await readFile(new URL("./members/functions/audio-archive.mjs", import.meta.url), "utf8"))
  .replace('import { S3Client, GetObjectCommand } from "@aws-sdk/client-s3";', 'class S3Client {} class GetObjectCommand { constructor(input) { this.input = input; } }')
  .replace('import { getSignedUrl } from "@aws-sdk/s3-request-presigner";', 'const getSignedUrl = null;');
const {createAudioArchive} = await import(`data:text/javascript;base64,${Buffer.from(source).toString("base64")}`);
const message = {id:"a".repeat(32),title:"A message",durationSeconds:70};
const song = {id:"b".repeat(32),title:"A song",durationSeconds:100};
const hiddenSong = {id:"d".repeat(32),title:"Hidden",durationSeconds:60,hidden:true};
const files = {"archive/catalog.json":{recordings:[message]},"songs/catalog.json":{recordings:[song,hiddenSong]}};
const read=[];
class Client { async send(cmd) {read.push(cmd.input.Key);const data=files[cmd.input.Key];if(!data){const e=Error();e.$metadata={httpStatusCode:404};throw e;}return {Body:{transformToString:async()=>JSON.stringify(data)}};} destroy(){} }
class Fail extends Error {constructor(code,message){super(message);this.code=code;}}
const archive=createAudioArchive(()=>({accountId:"test",bucket:"audio"}),Fail,{Client,sign:async(_c,cmd)=>`https://example.test/${cmd.input.Key}`,now:()=>1000});
assert.equal((await archive({data:{}})).recordings[0].id,message.id);
assert.equal((await archive({data:{collection:"songs"}})).recordings[0].id,song.id);
assert.equal((await archive({data:{collection:"songs"}})).recordings.length,1);
await assert.rejects(()=>archive({data:{id:hiddenSong.id}}),e=>e.code==="not-found");
assert.match((await archive({data:{id:song.id}})).url,/songs\//);
assert.match((await archive({data:{id:message.id}})).url,/archive\//);
await assert.rejects(()=>archive({data:{collection:"../bad"}}),e=>e.code==="invalid-argument");
await assert.rejects(()=>archive({data:{id:"c".repeat(32)}}),e=>e.code==="not-found");
assert.deepEqual(read,["archive/catalog.json","songs/catalog.json"]);
console.log("PASS: separate song and message catalogues, playback lookup, caching and validation");
