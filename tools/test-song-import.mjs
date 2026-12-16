import assert from "node:assert/strict";
import {mkdtemp,mkdir,writeFile,readFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
const root=await mkdtemp(join(tmpdir(),"lightcity-songs-test-")), source=join(root,"source");
await mkdir(source);await writeFile(join(source,"Example.mp3"),"test audio");
globalThis.songTest = {root,objects:new Map()};
const fake = `import {createHash} from "node:crypto";import {readFile,writeFile,mkdir} from "node:fs/promises";import {dirname} from "node:path";
export const ROOT=globalThis.songTest.root;export async function probe(){return {streams:[{codec_type:"audio"}],format:{duration:61}}}export async function digest(p){return createHash("sha256").update(await readFile(p)).digest("hex")}export async function save(p,d){await mkdir(dirname(p),{recursive:true});await writeFile(p,JSON.stringify(d))}
class Cmd{constructor(input){this.input=input}}class HeadObjectCommand extends Cmd{}class PutObjectCommand extends Cmd{}class GetObjectCommand extends Cmd{}
export async function client(){const objects=globalThis.songTest.objects;return {sdk:{HeadObjectCommand,PutObjectCommand,GetObjectCommand},s3:{destroy(){},async send(cmd){let x=cmd.input;if(cmd instanceof GetObjectCommand){if(!objects.has(x.Key)){let e=Error();e.$metadata={httpStatusCode:404};throw e}return {Body:{transformToString:async()=>objects.get(x.Key).body.toString()}}}if(cmd instanceof HeadObjectCommand){if(!objects.has(x.Key)){let e=Error();e.$metadata={httpStatusCode:404};throw e}let r=objects.get(x.Key);return {Metadata:r.meta,ContentLength:r.body.length}}let parts=[];if(typeof x.Body==="string")parts=[Buffer.from(x.Body)];else for await(const b of x.Body)parts.push(b);objects.set(x.Key,{body:Buffer.concat(parts),meta:x.Metadata||{}});return {}}}}}`;
const fakeURL=`data:text/javascript;base64,${Buffer.from(fake).toString("base64")}`;
const code=(await readFile(new URL("./songs/import.mjs",import.meta.url),"utf8")).replace("../audio-library/import.mjs",fakeURL);
process.argv[2]=source;await import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);
const catalog=JSON.parse(globalThis.songTest.objects.get("songs/catalog.json").body.toString());
assert.equal(catalog.recordings.length,1);assert.equal(catalog.recordings[0].title,"Example");
assert(globalThis.songTest.objects.has(`songs/${catalog.recordings[0].id}.mp3`));assert.equal(await readFile(join(source,"Example.mp3"),"utf8"),"test audio");
assert(!globalThis.songTest.objects.has("archive/catalog.json"));
console.log("PASS: song upload publishes to its own catalogue and preserves the original");
