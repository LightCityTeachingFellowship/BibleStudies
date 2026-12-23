import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
export const linkToken = () => randomBytes(32).toString("hex");
export const sharedLink = (id, token) => `https://auth.lightcityfellowship.com/Share/Shared/${id}/?access=${token}`;
export function validShareToken(token, expected) {
  if (typeof token !== "string" || !/^[a-f0-9]{64}$/.test(token) ||
      typeof expected !== "string" || !/^[a-f0-9]{64}$/.test(expected)) return false;
  return timingSafeEqual(createHash("sha256").update(token).digest(), createHash("sha256").update(expected).digest());
}
export const grantRef = (db, uid, id) => db.doc(`churchVideoActivity/${uid}/sharedVideos/${id}`);
export async function hasSharedVideo(db, uid, video) {
  if (!uid || video?.visibility !== "shared") return false;
  for (const id of [video.id, ...(video.replaces || [])]) if ((await grantRef(db,uid,id).get()).exists) return true;
  return false;
}
export async function visibleVideos(db, videos, uid, member = false) {
  const priority = {public:0,members:1,shared:2};
  const unique = new Map();
  for(const video of videos){const previous=unique.get(video.id);if(!previous || (priority[video.visibility]??3)>=(priority[previous.visibility]??3))unique.set(video.id,video);}
  const rows=[...unique.values()];
  const allowed = await Promise.all(rows.map(async video => video.visibility === "shared" ? hasSharedVideo(db,uid,video) : video.visibility === "public" || (member && video.visibility === "members")));
  return rows.filter((_, index) => allowed[index]);
}
export function createSharedVideoAccess({db,auth,fail}) {
  async function account(request) {
    const uid=request.auth?.uid;
    if(!uid || request.auth.token?.firebase?.sign_in_provider === "anonymous")throw new fail("unauthenticated","Sign in to unlock this video.");
    const user=await auth.getUser(uid);
    if(user.disabled || !user.emailVerified || !user.providerData?.length)throw new fail("permission-denied","Use a verified account.");
    return uid;
  }
  return {
    async list(request) {
      const uid=await account(request), snapshot=await db.doc("churchVideoLibrary/current").get();
      const videos=(snapshot.data()?.videos||[]).filter(video=>video.visibility==="shared");
      return {videos:await visibleVideos(db,videos,uid)};
    },
    async redeem(request) {
      const uid=await account(request), {videoId,token}=request.data||{};
      if(!/^[\w-]{11}$/.test(videoId||"") || !/^[a-f0-9]{64}$/.test(token||""))throw new fail("invalid-argument","The video link is incomplete.");
      const library=await db.doc("churchVideoLibrary/current").get();
      const video=library.data()?.videos?.find(row=>row.visibility==="shared"&&(row.id===videoId||row.replaces?.includes(videoId)));
      if(!video)throw new fail("not-found","This video is unavailable.");
      const job=(await db.doc("churchStudioPublications/"+video.id).get()).data();
      if(!validShareToken(token,job?.shareToken))throw new fail("permission-denied","This private video link is invalid.");
      await grantRef(db,uid,video.id).set({grantedAt:Date.now()});
      return {video};
    }
  };
}
