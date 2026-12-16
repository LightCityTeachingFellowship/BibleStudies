// One in-memory, account-scoped calendar cache for the app session.
export function calendarScope(state) {
  if (state?.status === "member" && state.user?.uid) return "member:" + state.user.uid;
  if (state?.status === "authenticated" && state.user?.uid) return "authenticated:" + state.user.uid;
  if (state?.status === "public") return "public";
  return null;
}
export function createCalendarCache({api,session,now=Date.now,freshMs=60000,maxAgeMs=600000}) {
  let scope = null, revision = 0;
  const entries = new Map();
  const unsubscribe = session.subscribe(state => {
    const next = calendarScope(state);
    if (next === scope) return;
    scope = next; revision++; entries.clear();
  });
  function peek(month) {
    if (!scope) return null;
    const entry = entries.get(month);
    return entry?.result && now() - entry.receivedAt < maxAgeMs ? entry : null;
  }
  async function load(month,{force=false}={}) {
    if (!scope) throw Error("Calendar account is not ready");
    const existing=entries.get(month);
    if (existing?.pending) return existing.pending;
    if (!force && existing?.result && now()-existing.receivedAt<freshMs) return existing;
    const expected=scope,ticket=revision,entry=existing||{};
    const pending=(async()=>{
      await api.ready;
      if (ticket!==revision||scope!==expected) throw Error("Calendar account changed");
      const result=await api.getCalendar(month);
      if (ticket!==revision||scope!==expected) throw Error("Calendar account changed");
      const saved={result,receivedAt:now()};entries.delete(month);entries.set(month,saved);
      while(entries.size>6) entries.delete(entries.keys().next().value);
      return saved;
    })();
    entry.pending=pending;entries.set(month,entry);
    try{return await pending;}finally{if(entries.get(month)===entry)delete entry.pending;}
  }
  return {peek,load,scope:()=>scope,clear:()=>entries.clear(),dispose(){revision++;entries.clear();unsubscribe();}};
}
export function currentCalendarMonth(now=Date.now(),zone=Intl.DateTimeFormat().resolvedOptions().timeZone||"Africa/Lagos") {
  const parts=new Intl.DateTimeFormat("en",{timeZone:zone,year:"numeric",month:"2-digit"}).formatToParts(new Date(now));
  return parts.find(p=>p.type==="year").value+"-"+parts.find(p=>p.type==="month").value;
}
