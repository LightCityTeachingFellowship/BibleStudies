import {realpath,rm} from "node:fs/promises";
import {join,dirname,basename,resolve} from "node:path";
import {ROOT} from "../audio-library/import.mjs";
const input=process.argv[2];if(!input)throw Error("Missing staging folder");
const parent=await realpath(join(ROOT,"tools/audio-library/work/lightcity-songs"));
const target=await realpath(resolve(input));
if(dirname(target)!==parent || !basename(target).startsWith("staged-"))throw Error("Refusing to remove a folder outside the song staging area");
await rm(target,{recursive:true});
