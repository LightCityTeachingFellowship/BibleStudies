import {client} from "../audio-library/import.mjs";
import {manageSongs} from "./manage-core.mjs";
const operation=process.argv[2],id=process.argv[3],value=process.argv[4];
const {s3,sdk}=await client();
try {const result=await manageSongs({s3,sdk,bucket:"lightcity-audio"},operation,id,value);console.log(JSON.stringify(result));}
catch(error){console.error("Song management failed:", error.$metadata?.httpStatusCode===412 ? "The catalogue changed. Refresh and retry." : error.message);process.exitCode=1;}
finally{s3.destroy();}
