import {readdir, mkdir, copyFile, link, mkdtemp} from "node:fs/promises";
import {spawn} from "node:child_process";
import {join, relative, resolve, dirname, extname} from "node:path";
import {ROOT} from "../audio-library/import.mjs";
const source = resolve(process.argv[2] || "");
if (!process.argv[2]) throw Error("Choose a folder containing songs.");
const work = join(ROOT, "tools/audio-library/work/lightcity-songs");
await mkdir(work, {recursive:true});
const stage = await mkdtemp(join(work, "staged-"));
const targetNames = new Set();
const ffmpeg = process.env.FFMPEG || join(ROOT, "tools/audio-pilot/runtime", process.platform === "win32" ? "ffmpeg.exe" : "ffmpeg");
async function walk(folder) {
  for (const entry of await readdir(folder, {withFileTypes:true})) {
    const from = join(folder, entry.name);
    if (entry.isDirectory()) { await walk(from); continue; }
    if (!entry.isFile() || ![".mp3", ".mp4", ".m4a", ".mpeg", ".wav"].includes(extname(from).toLowerCase())) continue;
    const rel = relative(source, from), mp3 = extname(from).toLowerCase() === ".mp3";
    const outRel = mp3 ? rel : rel.replace(/(?:\.mp3|\.m4a)?\.(?:mp4|m4a|mpeg|wav)$/i, "") + ".mp3";
    const normalized = outRel.toLocaleLowerCase();
    if (targetNames.has(normalized)) throw Error(`Two songs would have the same staged name: ${outRel}`);
    targetNames.add(normalized);
    const to = join(stage, outRel); await mkdir(dirname(to), {recursive:true});
    if (mp3) { try { await link(from, to); } catch (error) { if (!["EXDEV", "EPERM", "EACCES", "ENOTSUP"].includes(error.code)) throw error; await copyFile(from, to); } }
    else await new Promise((accept, reject) => {
      const process = spawn(ffmpeg, ["-nostdin", "-hide_banner", "-loglevel", "error", "-y", "-i", from, "-map", "0:a:0", "-vn", "-map_metadata", "-1", "-codec:a", "libmp3lame", "-b:a", "192k", to], {stdio:["ignore", "ignore", "pipe"]});
      let error = ""; process.stderr.on("data", data => {error += data.toString(); if (error.length > 4000) error = error.slice(-4000);});
      process.on("error", reject); process.on("exit", code => code === 0 ? accept() : reject(Error(`Could not convert ${rel}: ${error}`)));
    });
  }
}
await walk(source);
if (!targetNames.size) throw Error("No supported song files found.");
console.log(stage);
