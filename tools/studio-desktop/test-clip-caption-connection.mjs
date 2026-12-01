import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createYouTubeConnection} from './youtube-connection.mjs';
test('caption connection validates channel, owner, and returns timed captions',async()=>{
 const folder=await mkdtemp(join(tmpdir(),'lightcity-caption-test-'));
 try{
  const client=join(folder,'client.json');await writeFile(client,JSON.stringify({installed:{client_id:'test.apps.googleusercontent.com',client_secret:'test-secret'}}));
  const channel='UC'+'a'.repeat(22),id='abcdefghijk',calls=[];
  const secure={isEncryptionAvailable:()=>true,encryptString:s=>Buffer.from(s),decryptString:b=>b.toString()};
  const c=createYouTubeConnection({folder,safeStorage:secure,chooseFile:async()=>client,fileName:'captions.test',scope:'https://www.googleapis.com/auth/youtube.force-ssl',openBrowser:async url=>{const u=new URL(url);assert.equal(u.searchParams.get('scope'),'https://www.googleapis.com/auth/youtube.force-ssl');const callback=new URL(u.searchParams.get('redirect_uri'));callback.search=new URLSearchParams({state:u.searchParams.get('state'),code:'code'});await fetch(callback)},send:async(url)=>{url=String(url);calls.push(url);if(url.includes('oauth2.googleapis.com'))return Response.json({access_token:'access',refresh_token:'refresh',expires_in:3600});if(url.includes('/channels?'))return Response.json({items:[{id:channel,snippet:{title:'Church'}}]});if(url.includes('/videos?'))return Response.json({items:[{id,snippet:{channelId:channel}}]});if(url.includes('/captions?'))return Response.json({items:[{id:'caption',snippet:{language:'en',trackKind:'ASR',status:'serving'}}]});if(url.includes('/captions/caption?'))return new Response('WEBVTT\n\n00:00:01.000 --> 00:00:20.000\nA complete thought\n');throw Error('Unexpected request') }});
  await c.connect('admin');await assert.rejects(c.captions(id,'other'),/Connect your YouTube/);
  const result=await c.captions(id,'admin');assert.equal(result.automatic,true);assert.deepEqual(result.cues,[{start:1,end:20,text:'A complete thought'}]);assert.ok(calls.some(v=>v.includes('tfmt=vtt')));
  await assert.rejects(c.captions('../bad','admin'),/Choose a video/);
 }finally{await rm(folder,{recursive:true,force:true})}
});
