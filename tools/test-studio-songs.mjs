import assert from "node:assert/strict";import {readFile} from "node:fs/promises";import vm from "node:vm";
class Element {constructor(){this.children=[];this.listeners={};this.hidden=false;this.value="";this.textContent="";}addEventListener(n,f){this.listeners[n]=f}setAttribute(){}append(...x){this.children.push(...x)}replaceChildren(){this.children=[]}closest(){return view}trigger(n){this.listeners[n]?.({preventDefault(){}})}}
const view=new Element(),content=new Element(), ids=["studio-songs","studio-songs-status","studio-songs-actions","studio-songs-list","studio-songs-progress","studio-songs-configure","studio-songs-upload","studio-songs-refresh","admin-content"],els=Object.fromEntries(ids.map(id=>[id,new Element()]));els["admin-content"]=content;
let title="Song",hidden=false;const desktop={getSongUpload:async()=>({state:"complete",completed:1,total:1}),listSongs:async()=>[{id:"a".repeat(32),title,hidden}],renameSong:async(_id,v)=>{title=v},setSongVisible:async(_id,v)=>{hidden=!v}};
const doc={getElementById:id=>els[id],createElement:()=>new Element()}, src=await readFile(new URL("../script/studio-songs.mjs",import.meta.url),"utf8");
vm.runInNewContext(src,{document:doc,window:{LightCityDesktop:desktop},MutationObserver:class{observe(){}},setInterval(){}});
const settle=async()=>{for(let i=0;i<20;i++)await Promise.resolve()};await settle();
assert.equal(els["studio-songs-list"].children.length,1);let form=els["studio-songs-list"].children[0].children[0];form.children[0].value="New title";form.trigger("submit");await settle();assert.equal(title,"New title");
form=els["studio-songs-list"].children[0].children[0];form.children[5].trigger("click");await settle();assert.equal(hidden,true);assert.equal(els["studio-songs-list"].children[0].children[0].children[6].textContent,"Hidden");
console.log("PASS: Studio renders songs and handles rename and visibility controls");
