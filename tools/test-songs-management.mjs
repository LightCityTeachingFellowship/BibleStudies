import assert from "node:assert/strict";
import {manageSongs} from "./songs/manage-core.mjs";
const id="a".repeat(32), original={version:1,recordings:[{id,title:"Original",durationSeconds:90,sha256:"unchanged"}]};
let catalog=structuredClone(original),etag='"version-1"', writes=0;
class GetObjectCommand{constructor(input){this.input=input}}class PutObjectCommand{constructor(input){this.input=input}}
const sdk={GetObjectCommand,PutObjectCommand};
const s3={async send(cmd){if(cmd instanceof GetObjectCommand)return {ETag:etag,Body:{transformToString:async()=>JSON.stringify(catalog)}};assert.equal(cmd.input.IfMatch,etag);assert.equal(cmd.input.Key,"songs/catalog.json");catalog=JSON.parse(cmd.input.Body);etag='"version-2"';writes++;return {}}};
const connection={s3,sdk,bucket:"audio"};
assert.equal((await manageSongs(connection,"list"))[0].title,"Original");
await manageSongs(connection,"rename",id,"New title");assert.equal(catalog.recordings[0].title,"New title");assert.equal(catalog.recordings[0].sha256,"unchanged");
await manageSongs(connection,"visibility",id,"hidden");assert.equal(catalog.recordings[0].hidden,true);
await manageSongs(connection,"visibility",id,"visible");assert.equal(catalog.recordings[0].hidden,false);
await assert.rejects(()=>manageSongs(connection,"rename",id," "));await assert.rejects(()=>manageSongs(connection,"visibility","../bad","hidden"));assert.equal(writes,3);
console.log("PASS: Studio can rename, hide and restore songs without deleting audio");
