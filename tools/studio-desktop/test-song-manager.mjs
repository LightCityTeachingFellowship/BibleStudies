import test from "node:test";import assert from "node:assert/strict";import {mkdtemp,mkdir,writeFile,readFile,rm} from "node:fs/promises";import {tmpdir} from "node:os";import {join} from "node:path";import {createSongManager} from "./song-manager.mjs";
test("Studio configures a separate songs folder, lists and validates song changes",async t=>{
 const root=await mkdtemp(join(tmpdir(),"song-manager-"));t.after(()=>rm(root,{recursive:true,force:true}));const project=join(root,"project"),source=join(root,"songs"),prefs=join(root,"preferences.json");
 await Promise.all([mkdir(join(project,"tools/songs"),{recursive:true}),mkdir(join(project,"tools/audio-library/work/automatic-recorded"),{recursive:true}),mkdir(source)]);
 await writeFile(join(project,"tools/songs/run.ps1"),"");await writeFile(join(project,"tools/audio-library/work/automatic-recorded/config.private.json"),"{}");
 let args=[];const controller=createSongManager({preferencesFile:prefs,selectProject:()=>project,selectSource:()=>source,approveResume:()=>false,run:async(_bin,a)=>{args=a;return {stdout:"[]"}}});
 assert.equal((await controller.status()).state,"unconfigured");await controller.configure();assert.equal(JSON.parse(await readFile(prefs,"utf8")).source,source);
 const work=join(project,"tools/audio-library/work/lightcity-songs");await mkdir(work,{recursive:true});await writeFile(join(work,"status.json"),JSON.stringify({completed:1,total:1}));await writeFile(join(work,"activity.json"),JSON.stringify({state:"failed"}));assert.equal((await controller.status()).state,"failed");await writeFile(join(work,"activity.json"),JSON.stringify({state:"complete"}));
 assert.deepEqual(await controller.list(),[]);assert(args.includes("list"));await assert.rejects(()=>controller.rename("invalid","title"));await assert.rejects(()=>controller.rename("a".repeat(32),""));
 await controller.visibility("a".repeat(32),false);assert(args.includes("hidden"));
});
