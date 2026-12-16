import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
const id = "b".repeat(32), song = {id,title:"Song of praise",durationSeconds:120};
const stub = `export async function songRecordings(){return ${JSON.stringify([song])}};export async function archiveRecordings(){return []}`;
const moduleURL = `data:text/javascript;base64,${Buffer.from(stub).toString("base64")}`;
const source = (await readFile(new URL("../v2/src/archive-view.mjs",import.meta.url),"utf8")).replace('/script/audio-archive-api.mjs?v=songs-1',moduleURL).replace('./song-saved.mjs?v=1',`data:text/javascript;base64,${Buffer.from('export function songStore(){return {saved(){return false},set(){}}}').toString('base64')}`).replace('./content-menu.mjs',`data:text/javascript;base64,${Buffer.from("export function menuButton(document,label){const b=document.createElement(\"button\");b.textContent=label;return b}").toString("base64")}`);
const {createArchiveView} = await import(`data:text/javascript;base64,${Buffer.from(source).toString("base64")}`);
class Element {constructor(tag){this.tag=tag;this.children=[];this.value="";this.textContent="";this.hidden=false;this.options=[];}setAttribute(){}append(...items){this.children.push(...items);if(this.tag==="select")this.options=this.children;}replaceChildren(){this.children=[];if(this.tag==="select")this.options=[];}click(){this.onclick?.();}}
const document={createElement:tag=>new Element(tag),location:{origin:"https://lightcityfellowship.com"}};
let opened;const view=createArchiveView({document,services:{openWatch:async item=>{opened=item;}},collection:"songs"});
view.activate();for(let i=0;i<5;i++)await Promise.resolve();
assert.equal(view.element.children[0].textContent,"LightCity songs");
const list=view.element.children[5];assert.equal(list.children.length,1);assert.equal(list.children[0].children[1].children[0].children[0].textContent,song.title);
list.children[0].children[1].children[0].children[0].onclick({preventDefault(){}});await Promise.resolve();assert.deepEqual(opened,{id,kind:"archive",mode:"audio"});
view.element.children[1].value="missing";view.element.children[1].oninput();assert.equal(list.children.length,0);
view.dispose();console.log("PASS: songs appear in a separate searchable section and open the archive player");
