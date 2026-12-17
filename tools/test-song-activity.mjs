import assert from 'node:assert/strict';
import {createSongActivity} from './members/functions/song-activity.mjs';
class Fail extends Error{constructor(code,message){super(message);this.code=code;}}
const store=new Map(),id='a'.repeat(32), other='b'.repeat(32);let tick=1;
const db={runTransaction:async fn=>fn({get:async r=>({exists:store.has(r.k),data:()=>store.get(r.k)}),set:(r,v)=>store.set(r.k,v)}),collection(path){return {doc(key){const k=path+'/'+key;return {k,set:async v=>store.set(k,v),delete:async()=>store.delete(k)}},orderBy(){return this},limit(){return this},get:async()=>({docs:[...store].filter(([k])=>k.startsWith(path+'/')).map(([k,v])=>({id:k.split('/').at(-1),data:()=>v}))})}}};
const auth={getUser:async()=>({emailVerified:true,providerData:[{}]})},handler=createSongActivity({db,auth,fail:Fail,now:()=>tick++,songs:async()=>[{id,title:'Song'}]});
const req=(uid,data={})=>({auth:{uid,token:{firebase:{sign_in_provider:'google.com'}}},data:{accountUid:uid,...data}});
const eventId='c'.repeat(32); await handler.update(req('a',{action:'play',id,eventId}));await handler.update(req('a',{action:'play',id,eventId}));assert.equal((await handler.get(req('a'))).plays[0].count,1,'retries never duplicate a play');await handler.update(req('a',{action:'save',id}));await handler.update(req('a',{action:'record',id}));assert.equal((await handler.get(req('a'))).saved[0].title,'Song');assert.equal((await handler.get(req('b'))).saved.length,0);await assert.rejects(handler.update(req('a',{action:'save',id:other})),e=>e.code==='not-found');await assert.rejects(handler.get({auth:{uid:'a'},data:{accountUid:'b'}}),e=>e.code==='permission-denied');await handler.update(req('a',{action:'unsave',id}));assert.equal((await handler.get(req('a'))).saved.length,0);assert.equal((await handler.get(req('a'))).history.length,1);console.log('PASS: synced songs enforce account isolation and catalogue validation');

await handler.update(req('a',{action:'record',id,seconds:75,duration:300}));
const track=(await handler.get(req('a'))).history[0];
assert.equal(track.seconds,75);
assert.equal(track.duration,300);
assert.equal(track.completed,false);
assert.equal((await handler.get(req('b'))).history.length,0);
await handler.update(req('a',{action:'record',id,seconds:300,duration:300}));
assert.equal((await handler.get(req('a'))).history[0].completed,true);
console.log('PASS: song progress sync and completion are account scoped');
