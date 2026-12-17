import {execFile} from "node:child_process";
import {promisify} from "node:util";
import {join} from "node:path";
import {createArchiveUpload} from "./archive-upload.mjs";
const execute = promisify(execFile);
export function createSongManager({preferencesFile, selectProject, selectSource, approveResume, run = execute}) {
  const uploads = createArchiveUpload({preferencesFile, selectProject, selectSource, approveResume, mode:"songs"});
  async function manage(operation, id = "", value = "") {
    if (!["list", "rename", "visibility", "author", "artwork"].includes(operation)) throw Error("Invalid song action");
    if (operation !== "list" && !/^[a-f0-9]{32}$/.test(id)) throw Error("Invalid song ID");
    if (operation === "rename" && (typeof value !== "string" || !value.trim() || value.trim().length > 160 || /[\x00-\x1f\x7f]/.test(value))) throw Error("Invalid song title");
    if (operation === "visibility" && !["visible", "hidden"].includes(value)) throw Error("Invalid song visibility");
    const status = await uploads.status();
    if (["running", "checking", "stale-lock"].includes(status.state)) throw Error("Wait for the song upload to finish before editing.");
    const folder = await uploads.project(); if (!folder) throw Error("Choose your website and song folders first.");
    const powershell = join(process.env.SystemRoot || "C:/Windows", "System32/WindowsPowerShell/v1.0/powershell.exe");
    const args = ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", join(folder,"tools/songs/manage.ps1"), "-Operation", operation];
    if (operation !== "list") args.push("-SongId",id,"-Value",value);
    const env = {...process.env, PSModulePath: join(process.env.SystemRoot || "C:/Windows", "System32/WindowsPowerShell/v1.0/Modules")};
    const {stdout} = await run(powershell, args, {cwd:folder, env, windowsHide:true, timeout:60000, maxBuffer:1024*1024});
    return JSON.parse(stdout);
  }
  return {...uploads, author:(id,value)=>manage("author",id,value), artwork:(id,path)=>manage("artwork",id,path), list:()=>manage("list"), rename:(id,title)=>manage("rename",id,title), visibility:(id,visible)=>manage("visibility",id,visible ? "visible" : "hidden")};
}
