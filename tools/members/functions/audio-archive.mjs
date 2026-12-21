import { S3Client, GetObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
export const validArchiveId = (id) => typeof id === "string" && /^[a-f0-9]{32}$/.test(id);
export function archiveFilename(title) {
  return (String(title || "LightCity message").replace(/[\\/:*?"<>|\x00-\x1f\x7f]/g, " ").trim().slice(0, 170) || "LightCity message") + ".mp3";
}
export function createAudioArchive(config, fail, { Client = S3Client, sign = getSignedUrl, now = Date.now, requireMember = async () => { throw new fail('permission-denied','Members only'); }, requireAdmin = async () => { throw new fail('permission-denied','Admin access required'); } } = {}) {
  const caches = new Map();
  return async (request) => {
    const data = request.data || {};
    if (data.id !== undefined && !validArchiveId(data.id)) throw new fail("invalid-argument", "Invalid archive recording");
    if (data.collection !== undefined && !["messages", "songs"].includes(data.collection)) throw new fail("invalid-argument", "Invalid audio collection");
    const c = config(), client = new Client({ region: "auto", forcePathStyle: true, endpoint: `https://${c.accountId}.r2.cloudflarestorage.com`, credentials: { accessKeyId: c.accessKeyId, secretAccessKey: c.secretAccessKey } });
    const load = async (collection) => {
      const cached = caches.get(collection);
      if (collection !== 'songs' && cached && now() < cached.until) return cached.rows;
      const prefix = collection === "songs" ? "songs" : "archive";
      try {
        const object = await client.send(new GetObjectCommand({ Bucket: c.bucket, Key: `${prefix}/catalog.json` }), { abortSignal: AbortSignal.timeout(15000) });
        const result = JSON.parse(await object.Body.transformToString());
        if (!Array.isArray(result.recordings)) throw Error("Invalid catalogue");
        const rows = result.recordings.filter(r => (collection !== "songs" || r.hidden !== true) && validArchiveId(r.id) && typeof r.title === "string" && Number(r.durationSeconds) > 0).map(({id,title,group,year,series,durationSeconds,bytes,author,artwork,visibility}) => ({id,title,group,year,series,durationSeconds,bytes, ...(collection === "songs" ? {author:typeof author === "string" ? author.slice(0,120) : "", artwork:artwork === true, visibility:visibility === 'members' ? 'members' : 'public'} : {})}));
        caches.set(collection, { rows, until: now() + 30000 });
        return rows;
      } catch (error) {
        if (error.$metadata?.httpStatusCode === 404) { caches.set(collection, {rows: [], until: now() + 10000}); return []; }
        throw new fail("unavailable", "The audio collection could not load. Please retry.");
      }
    };
    try {
      if (data.action === "change-access") {
        await requireAdmin(request);
        if (!validArchiveId(data.id) || !["public","members"].includes(data.visibility) || !["public","members"].includes(data.expectedVisibility))
          throw new fail("invalid-argument","Choose a song and its audience.");
        const key = "songs/catalog.json";
        const object = await client.send(new GetObjectCommand({Bucket:c.bucket,Key:key}));
        const catalogue = JSON.parse(await object.Body.transformToString());
        const song = catalogue.recordings.find(row => row.id === data.id);
        if (!song) throw new fail("not-found","Song not found.");
        if ((song.visibility === "members" ? "members" : "public") !== data.expectedVisibility)
          throw new fail("aborted","The audience changed. Refresh Studio and try again.");
        if (!object.ETag) throw new fail("aborted","Refresh Studio and try again.");
        song.visibility = data.visibility;
        try { await client.send(new PutObjectCommand({Bucket:c.bucket,Key:key,Body:JSON.stringify(catalogue),ContentType:"application/json",CacheControl:"no-cache",IfMatch:object.ETag})); }
        catch(error) { if(error.$metadata?.httpStatusCode===412) throw new fail("aborted","The catalogue changed. Refresh Studio and try again."); throw error; }
        return {id:song.id,visibility:song.visibility};
      }
      if (!data.id) { const collection = data.collection || "messages"; let rows=await load(collection); if(collection!=="songs")return {collection,recordings:rows};
        if (data.includeMembers === true) await requireMember(request);
        else rows=rows.filter(row=>row.visibility!=="members");
        return {collection, recordings:await Promise.all(rows.map(async row=>row.artwork ? {...row,artworkUrl:await sign(client,new GetObjectCommand({Bucket:c.bucket,Key:`songs/artwork/${row.id}`}),{expiresIn:28800})}:row))}; }
      const collections = data.collection ? [data.collection] : ["messages", "songs"];
      let row, collection;
      for (const type of collections) { row = (await load(type)).find(r => r.id === data.id); if (row) { collection = type; break; } }
      if (!row) throw new fail("not-found", "Recording not found");
      if (collection === "songs" && row.visibility === "members") {
        await requireMember(request);
        if(data.download === true) throw new fail("permission-denied","Members-only songs are available for streaming.");
      }
      const prefix = collection === "songs" ? "songs" : "archive";
      const disposition = data.download ? "attachment; filename=\"LightCity audio.mp3\"; filename*=UTF-8''" + encodeURIComponent(archiveFilename(row.title)).replace(/['()*]/g, c => "%" + c.charCodeAt(0).toString(16).toUpperCase()) : undefined;
      const url = await sign(client, new GetObjectCommand({ Bucket: c.bucket, Key: `${prefix}/${row.id}.mp3`, ResponseContentType: "audio/mpeg", ...(disposition ? {ResponseContentDisposition: disposition} : {}) }), { expiresIn: 28800 });
      const artworkUrl = collection === "songs" && row.artwork ? await sign(client,new GetObjectCommand({Bucket:c.bucket,Key:`songs/artwork/${row.id}`}),{expiresIn:28800}) : undefined;
      return {...row, collection, url, ...(artworkUrl ? {artworkUrl} : {}), expiresAt: now() + 28800000};
    } finally { client.destroy(); }
  };
}
