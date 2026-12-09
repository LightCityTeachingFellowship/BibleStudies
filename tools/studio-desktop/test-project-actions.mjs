import test from 'node:test';import assert from 'node:assert/strict';import {join} from 'node:path';import {createProjectActions} from './project-actions.mjs';
test('rejects private files and outside paths',()=>{const a=createProjectActions({dialog:{},shell:{},getWindow:()=>null,home:'C:/Users/example'});assert.equal(a.selectedPath(join(a.project,'v2','app.css')),'v2/app.css');assert.throws(()=>a.selectedPath(join(a.project,'..','LightCity-Release-Keys','signing.jks')));assert.throws(()=>a.selectedPath(join(a.project,'tools','service-account-key.json')));assert.throws(()=>a.selectedPath(join(a.project,'_windows-build-123','index.html')));});
test('commit and sync includes only eligible changes',async()=>{const calls=[],messages=[];const run=async(command,args)=>{calls.push(args);if(args[0]==='status')return {stdout:' M v2/app.css\0?? tools/service-account-key.json\0'};if(args[0]==='diff')return {stdout:calls.some(c=>c[0]==='add')?'v2/app.css\0':''};if(args[0]==='branch')return {stdout:'website-work'};if(args[0]==='rev-parse')throw Error('no remote branch');return {stdout:''};};const dialog={showMessageBox:async(_w,data)=>{messages.push(data);return {response:0};}};const a=createProjectActions({home:'C:/Users/example',dialog,run,getWindow:()=>null,shell:{}});await a.upload();assert.ok(calls.some(c=>c[0]==='add'&&c.join('|')==='add|-A|--|v2/app.css'));assert.ok(calls.some(c=>c[0]==='push'&&c.includes('website-work')));assert.match(messages[0].detail,/Skipped private/);});
test('cancel does not stage or upload',async()=>{const calls=[];const run=async(_c,args)=>{calls.push(args);return {stdout:' M v2/app.css\0'};};const a=createProjectActions({home:'C:/Users/example',dialog:{showMessageBox:async()=>({response:1})},run,getWindow:()=>null,shell:{}});await a.upload();assert.ok(!calls.some(c=>c[0]==='add'||c[0]==='push'));});

test('Android builds use automatic patch numbering and cancel does not build',async()=>{
 const {mkdtemp,mkdir,writeFile,rm}=await import('node:fs/promises');const {tmpdir}=await import('node:os');
 const home=await mkdtemp(join(tmpdir(),'studio-version-'));
 try{
  const parent=join(home,'OneDrive','Desktop','LightCityApp_Project');
  const project=join(parent,'LightCity-Website'),android=join(parent,'LightCity-Android');
  await mkdir(join(project,'tools'),{recursive:true});await mkdir(join(android,'android','app'),{recursive:true});
  await writeFile(join(project,'tools','Build-Android-From-Website.ps1'),'');
  await writeFile(join(android,'android','app','build.gradle'),'versionName "1.1.0"\n');
  for(const [response,expected] of [[0,true],[1,false]]){
   const calls=[],opened=[];const actions=createProjectActions({home,dialog:{showMessageBox:async(_w,opts)=>opts.title==='Build Android app'?{response}:{response:0}},shell:{showItemInFolder:file=>opened.push(file)},getWindow:()=>null,run:async(_cmd,args)=>{calls.push(args);return {stdout:''}}});
   await actions.buildAndroid();
   if(expected){assert.equal(calls.length,1);assert.ok(!calls[0].includes('-ReleaseType')); assert.match(opened[0],/LightCity v1\.1\.0\.apk$/)}else assert.equal(calls.length,0);
  }
 }finally{await rm(home,{recursive:true,force:true})}
});
