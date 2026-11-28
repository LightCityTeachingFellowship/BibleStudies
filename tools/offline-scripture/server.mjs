import http from 'node:http';
import {spawn,execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {randomBytes} from 'node:crypto';
import {createInterface} from 'node:readline';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {loadBible,findReferences} from './bible.mjs';
const [python,model]=process.argv.slice(2);if(!python||!model)throw Error('Provide Python and the offline model paths.');
const bible=await loadBible(new URL('../../bibles/KJV.json',import.meta.url)),token=randomBytes(24).toString('hex');let listening=null,status='Stopped',preview=null,live=null,recent='',partial='',level=0;const port=Number(process.env.SCRIPTURE_PORT)||18734;
const html=await readFile(new URL('./preview.html',import.meta.url),'utf8');
function reply(res,code,value,type='application/json'){res.writeHead(code,{'Content-Type':type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(type==='application/json'?JSON.stringify(value):value)}
const server=http.createServer(async(req,res)=>{try{const url=new URL(req.url,`http://127.0.0.1:${port}`);if(req.method==='GET'&&url.pathname==='/')return reply(res,200,html.replace('__TOKEN__',token),'text/html; charset=utf-8');
 if(req.method==='GET'&&url.pathname==='/overlay')return reply(res,200,await readFile(new URL('./overlay.html',import.meta.url),'utf8'),'text/html; charset=utf-8');
 if(req.method==='GET'&&url.pathname==='/state')return reply(res,200,{status,preview,live,recent,partial,level});
 if(req.method==='GET'&&url.pathname==='/devices'){const {stdout}=await promisify(execFile)(python,[fileURLToPath(new URL('./listen.py',import.meta.url)),'--devices']);return reply(res,200,JSON.parse(stdout))}
 if(req.method!=='POST'||req.headers['x-scripture-token']!==token||req.headers.origin!==`http://127.0.0.1:${port}`)return reply(res,403,{error:'Not permitted.'});let body='';for await(const chunk of req){body+=chunk;if(body.length>4096)throw Error('Request too large')}const data=JSON.parse(body||'{}');
 if(url.pathname==='/search'){const result=findReferences(String(data.query||''),bible);if(!result.length)throw Error('Reference not found. Try John 1:1.');preview=result[0]}
 else if(url.pathname==='/show'){if(!preview)throw Error('Select a verse first.');live=preview}
 else if(url.pathname==='/clear')live=null;
 else if(url.pathname==='/stop'){listening?.kill();listening=null;status='Stopped';partial='';level=0}
 else if(url.pathname==='/start'){if(listening)throw Error('Already listening.');if(!Number.isInteger(data.device)||data.device<0)throw Error('Choose an audio input.');status='Starting…';const child=spawn(python,[fileURLToPath(new URL('./listen.py',import.meta.url)),model,String(data.device)],{stdio:['ignore','pipe','pipe']});listening=child;let error='';child.stderr.on('data',part=>{error=(error+part).slice(-1000)});child.on('error',e=>{if(listening===child){status=e.message;listening=null}});child.on('exit',code=>{if(listening===child){status=code?'Audio stopped: '+(error||'check the input'):'Stopped';listening=null}});const lines=createInterface({input:child.stdout});lines.on('line',line=>{try{const value=JSON.parse(line);if(value.ready)status='Listening: '+value.ready;if(typeof value.level==='number')level=value.level;if(typeof value.partial==='string')partial=value.partial;if(value.text){recent=value.text;const matches=findReferences(value.text,bible);if(matches.length)preview=matches.at(-1)}}catch{}})}else return reply(res,404,{error:'Not found'});return reply(res,200,{ok:true})
 }catch(error){reply(res,400,{error:error.message})}});
server.listen(port,'127.0.0.1',()=>console.log(`Open http://127.0.0.1:${port}/ — OBS source http://127.0.0.1:${port}/overlay`));
process.on('SIGINT',()=>{listening?.kill();server.close(()=>process.exit())});
