export function songScope(session) { const u = session?.state?.user; return u && !u.isAnonymous && u.uid ? "user:" + u.uid : "device"; }
export function songStore(session, storage = globalThis.localStorage, notify = () => globalThis.dispatchEvent?.(new Event("lightcity-song-saved"))) {
  const key = () => "lc-saved-songs:v1:" + songScope(session);
  const read = () => { try { const rows = JSON.parse(storage.getItem(key()) || "[]"); return Array.isArray(rows) ? rows.filter(r => /^[a-f0-9]{32}$/.test(r.id)) : []; } catch { return []; } };
  const historyKey = () => "lc-song-history:v1:" + songScope(session);
  const history = () => { try { const rows=JSON.parse(storage.getItem(historyKey())||"[]"); return Array.isArray(rows)?rows.filter(r=>/^[a-f0-9]{32}$/.test(r.id)):[]; } catch { return []; } };
  const record = (id,title) => { if (!/^[a-f0-9]{32}$/.test(id)) throw Error("Invalid song"); const rows=history().filter(r=>r.id!==id); rows.unshift({id,title:String(title||id).slice(0,300),updatedAt:Date.now()}); storage.setItem(historyKey(),JSON.stringify(rows.slice(0,500))); notify(); };
  const removeHistory = id => { storage.setItem(historyKey(),JSON.stringify(history().filter(r=>r.id!==id))); notify(); };
  return { rows:read, history, record, removeHistory, saved:id => read().some(r=>r.id===id), set(id,title,wanted) { if (!/^[a-f0-9]{32}$/.test(id)) throw Error("Invalid song"); const rows=read().filter(r=>r.id!==id); if(wanted)rows.unshift({id,title:String(title||id).slice(0,300),updatedAt:Date.now()}); storage.setItem(key(),JSON.stringify(rows)); notify(); return wanted; } };
}
