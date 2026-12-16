const validId = id => typeof id === "string" && /^[a-f0-9]{32}$/.test(id);
export async function manageSongs({s3, sdk, bucket}, operation, id, value) {
  if (!["list", "rename", "visibility"].includes(operation)) throw Error("Invalid song action");
  if (operation !== "list" && !validId(id)) throw Error("Invalid song ID");
  if (operation === "rename" && (typeof value !== "string" || !value.trim() || value.trim().length > 160 || /[\x00-\x1f\x7f]/.test(value))) throw Error("Invalid song title");
  if (operation === "visibility" && !["visible", "hidden"].includes(value)) throw Error("Invalid song visibility");
  let catalog = {version:1, recordings:[]}, etag;
  try {
    const response = await s3.send(new sdk.GetObjectCommand({Bucket:bucket,Key:"songs/catalog.json"}));
    etag = response.ETag; catalog = JSON.parse(await response.Body.transformToString());
    if (!Array.isArray(catalog.recordings)) throw Error("Invalid song catalogue");
  } catch (error) { if (error.$metadata?.httpStatusCode !== 404) throw error; }
  if (operation === "list") return catalog.recordings.filter(row => validId(row.id) && typeof row.title === "string").map(({id,title,hidden,durationSeconds}) => ({id,title,hidden:hidden===true,durationSeconds}));
  const song = catalog.recordings.find(row => row.id === id);
  if (!song) throw Error("Song not found");
  if (operation === "rename") song.title = value.trim();
  else song.hidden = value === "hidden";
  if (!etag) throw Error("The song catalogue changed. Refresh and try again.");
  await s3.send(new sdk.PutObjectCommand({Bucket:bucket,Key:"songs/catalog.json",Body:JSON.stringify(catalog),ContentType:"application/json",CacheControl:"no-cache",IfMatch:etag}));
  return {id:song.id,title:song.title,hidden:song.hidden===true};
}
