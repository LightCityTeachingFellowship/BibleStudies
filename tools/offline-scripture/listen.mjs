import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {fileURLToPath} from 'node:url';
import {loadBible,findReferences} from './bible.mjs';
const [python,model]=process.argv.slice(2);if(!python||!model){console.error('Usage: node listen.mjs PATH_TO_PYTHON PATH_TO_VOSK_MODEL');process.exit(1)}
const bible=await loadBible(new URL('../../bibles/KJV.json',import.meta.url));
const child=spawn(python,[fileURLToPath(new URL('./listen.py',import.meta.url)),model],{stdio:['ignore','pipe','inherit']});
child.on('error',error=>{console.error(error.message);process.exitCode=1});
child.on('exit',code=>{if(code)process.exitCode=code});
for await(const line of createInterface({input:child.stdout})){try{const {text}=JSON.parse(line);for(const match of findReferences(text,bible)){console.log('\n'+match.reference);for(const verse of match.lines)console.log(verse.verse+' '+verse.text)}}catch(error){console.error('Could not read speech result:',error.message)}}
