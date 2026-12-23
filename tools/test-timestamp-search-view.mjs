import assert from 'node:assert/strict';
import {createTimestampSearch} from '../v2/src/timestamp-search-view.mjs';
class Element {
 constructor(){this.children=[];this.hidden=false;this.open=false;}
 append(...children){this.children.push(...children)}
 replaceChildren(...children){this.children=children}
 setAttribute(){}
 close(){this.open=false}
 focus(){}
}
const document={location:{hostname:'example.com'},createElement:()=>new Element(),addEventListener(){},removeEventListener(){}};
let requests=0;
const services={api:{getVideoCaptions:async()=>{requests++;return {available:true,cues:[{start:1,end:2,text:'Example'}]}}}};
const view=createTimestampSearch({document,services});
const video={kind:'video',id:'abcdefghijk'};
await view.setVideo(video,{live:true});
assert.equal(view.element.hidden,true);
assert.equal(requests,0);
await view.setVideo(video,{live:false});
assert.equal(view.element.hidden,false);
assert.equal(requests,1);
await view.setVideo(video,{live:true});
assert.equal(view.element.hidden,true);
await view.setVideo(video,{live:false});
assert.equal(view.element.hidden,false);
assert.equal(requests,2);
services.api.getVideoCaptions=async()=>({available:false});
await view.setVideo({kind:'video',id:'12345678901'});
assert.equal(view.element.hidden,true);
services.api.getVideoCaptions=async()=>({available:true,cues:[]});
await view.setVideo({kind:'video',id:'12345678902'});
assert.equal(view.element.hidden,true);
services.api.getVideoCaptions=async()=>{throw Error('unavailable');};
await view.setVideo({kind:'video',id:'12345678903'});
assert.equal(view.element.hidden,true);
view.dispose();
console.log('Live search visibility checks passed.');
