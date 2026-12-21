import {readFile,stat} from 'node:fs/promises';
const validId = id => typeof id === "string" && /^[a-f0-9]{32}$/.test(id);
export async function manageSongs({s3, sdk, bucket}, operation, id, value) {
  if (!["list", "rename", "visibility", "author", "artwork"].includes(operation)) throw Error("Invalid song action");
  if (operation !== "list" && !validId(id)) throw Error("Invalid song ID");
  if (operation === "rename" && (typeof value !== "string" || !value.trim() || value.trim().length > 160 || /[\x00-\x1f\x7f]/.test(value))) throw Error("Invalid song title");
  if (operation === "visibility" && !["visible", "hidden"].includes(value)) throw Error("Invalid song visibility");
  if (operation === "author" && (typeof value !== "string" || value.trim().length > 120 || /[\x00-\x1f\x7f]/.test(value))) throw Error("Invalid author");
  let catalog = {version:1, recordings:[]}, etag;
  try {
    const response = await s3.send(new sdk.GetObjectCommand({Bucket:bucket,Key:"songs/catalog.json"}));
    etag = response.ETag; catalog = JSON.parse(await response.Body.transformToString());
    if (!Array.isArray(catalog.recordings)) throw Error("Invalid song catalogue");
  } catch (error) { if (error.$metadata?.httpStatusCode !== 404) throw error; }
  if (operation === "list") return catalog.recordings.filter(row => validId(row.id) && typeof row.title === "string").map(({id,title,hidden,durationSeconds,author,artwork,visibility}) => ({id,title,hidden:hidden===true,durationSeconds,author:author||"",artwork:artwork===true,visibility:visibility==='members'?'members':'public'}));
  const song = catalog.recordings.find(row => row.id === id);
  if (!song) throw Error("Song not found");
  if (operation === "rename") song.title = value.trim();
  else if (operation === "author") song.author = value.trim();
  else if (operation === "visibility") song.hidden = value === "hidden";
  else if (operation === "artwork") {
    const info = await stat(value); if (!info.isFile() || info.size > 5*1024*1024) throw Error("Choose an image under 5 MB");
    const bytes=await readFile(value), png=bytes.length>8 && bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])), jpg=bytes.length>3&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255;
    if(!png&&!jpg)throw Error("Choose a PNG or JPEG image");
    await s3.send(new sdk.PutObjectCommand({Bucket:bucket,Key:`songs/artwork/${id}`,Body:bytes,ContentType:png?"image/png":"image/jpeg",CacheControl:"private, max-age=3600"})); song.artwork=true;
  }
  if (!etag) throw Error("The song catalogue changed. Refresh and try again.");
  await s3.send(new sdk.PutObjectCommand({Bucket:bucket,Key:"songs/catalog.json",Body:JSON.stringify(catalog),ContentType:"application/json",CacheControl:"no-cache",IfMatch:etag}));
  return {id:song.id,title:song.title,hidden:song.hidden===true};
}
