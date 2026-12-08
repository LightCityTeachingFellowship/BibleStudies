import assert from 'node:assert/strict';
import {createCaptionSearch} from './caption-search.mjs';
class Failure extends Error {constructor(code,message){super(message);this.code=code}}
const pub='abcdefghijk',priv='123456789ab',docs=new Map(),library={videos:[{id:pub,visibility:'public'},{id:priv,visibility:'members'}]};
const db={doc(path){return {async get(){if(path==='churchVideoLibrary/current')return {exists:true,data:()=>library};if(path.startsWith('churchMembers/'))return {exists:path.endsWith('/member'),data:()=>({active:true})};const data=docs.get(path);return {exists:!!data,data:()=>data}},async set(data){docs.set(path,data)}}}};
const auth={async getUser(uid){return {uid,disabled:false,emailVerified:true,providerData:[{}],email:uid==='admin'?'admin@example.com':'member@example.com'}}};
const service=createCaptionSearch({db,auth,fail:Failure,emails:()=> 'admin@example.com'});
const admin={auth:{uid:'admin'},data:{accountUid:'admin',videoId:pub,cues:[{start:1,end:3,text:'God is good'}]}};
await service.manage(admin);
assert.equal((await service.read({data:{videoId:pub}})).cues[0].text,'God is good');
await service.manage({...admin,data:{...admin.data,videoId:priv}});
await assert.rejects(service.read({data:{videoId:priv}}),e=>e.code==='permission-denied');
assert.equal((await service.read({auth:{uid:'member'},data:{videoId:priv}})).available,true);
await assert.rejects(service.manage({...admin,auth:{uid:'member'},data:{...admin.data,accountUid:'member'}}),e=>e.code==='permission-denied');
library.videos[0].visibility='members';
await assert.rejects(service.read({data:{videoId:pub}}),e=>e.code==='permission-denied');
await assert.rejects(service.manage({...admin,data:{...admin.data,cues:[{start:4,end:2,text:'invalid'}]}}),e=>e.code==='invalid-argument');
console.log('Caption access and validation checks passed');
