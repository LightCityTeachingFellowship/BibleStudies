import assert from 'node:assert/strict';
import {songStore} from '../v2/src/song-saved.mjs';
const values=new Map(), storage={getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v)}, session={state:{user:null}}, id='a'.repeat(32), store=songStore(session,storage,()=>{});
store.set(id,'Song',true); store.record(id,'Song'); assert.equal(store.rows().length,1); assert.equal(store.history().length,1);
session.state.user={uid:'one'}; assert.equal(store.rows().length,0); store.set(id,'Account song',true); assert.equal(store.saved(id),true); session.state.user={uid:'two'}; assert.equal(store.saved(id),false); session.state.user=null; assert.equal(store.rows()[0].title,'Song'); store.set(id,'Song',false); store.removeHistory(id); assert.equal(store.rows().length,0); assert.equal(store.history().length,0);
console.log('PASS: saved songs and history stay scoped to the active account or device');

store.record(id,'Song',75,300);
store.record(id,'Song');
assert.equal(store.history()[0].seconds,75);
assert.equal(store.history()[0].duration,300);
assert.equal(store.history()[0].completed,false);
store.record(id,'Song',299,300);
assert.equal(store.history()[0].completed,true);
store.record(id,'Song',3,300);
assert.equal(store.history()[0].completed,false);
console.log('PASS: reopening preserves progress and replay resets completion');
