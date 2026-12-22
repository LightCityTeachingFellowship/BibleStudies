const panel = document.getElementById("studio-songs");
const desktop = window.LightCityDesktop;
if (panel && desktop?.getSongUpload && desktop?.listSongs) {
  const get = id => document.getElementById(id);
  const status = get("studio-songs-status"), actions = get("studio-songs-actions"), list = get("studio-songs-list"), progress = get("studio-songs-progress");
  const configure = get("studio-songs-configure"), upload = get("studio-songs-upload"), refreshButton = get("studio-songs-refresh");
  const otherUpload = get("studio-songs-upload-other");
  const labels = {unconfigured:"Choose your website project and songs folders to get started.", paused:"Ready to upload songs.", running:"Preparing and uploading songs. Originals stay in your folder.", complete:"Song upload complete.", failed:"The upload stopped. Check the files and try again.", "stale-lock":"The previous upload stopped unexpectedly. You can retry.", checking:"Checking upload status…"};
  let busy = false, polling = false, lastState = "", listLoaded = false, actionError = "";
  actions.hidden = false;
  async function drawList() {
    const rows = await desktop.listSongs();
    if (!Array.isArray(rows)) throw Error("Invalid song list");
    list.replaceChildren();
    if (!rows.length) {const empty=document.createElement("li");empty.textContent="No songs uploaded yet.";list.append(empty);}
    for (const row of rows) {
      if (!/^[a-f0-9]{32}$/.test(row?.id || "") || typeof row.title !== "string") continue;
      const item = document.createElement("li"), form = document.createElement("form"), input = document.createElement("input"), save = document.createElement("button"), toggle = document.createElement("button"), state = document.createElement("span");
      input.type="text";input.value=row.title;input.maxLength=160;input.setAttribute("aria-label","Song title");input.required=true;
      save.type="submit";save.textContent="Save title";toggle.type="button";toggle.textContent=row.hidden ? "Show song" : "Hide song";state.textContent=row.hidden ? "Hidden" : "Visible";
      form.addEventListener("submit",event=>{event.preventDefault();void perform(async()=>{await desktop.renameSong(row.id,input.value);await drawList();},"Could not save the song title.");});
      toggle.addEventListener("click",()=>void perform(async()=>{await desktop.setSongVisible(row.id,!!row.hidden);await drawList();},"Could not change the song visibility."));
      const author=document.createElement("input"), saveAuthor=document.createElement("button"), artwork=document.createElement("button"); author.value=row.author||""; author.maxLength=120; author.placeholder="Author or artist"; author.setAttribute("aria-label","Song author"); saveAuthor.type="button";saveAuthor.textContent="Save author";artwork.type="button";artwork.textContent=row.artwork?"Change artwork":"Add artwork";
      saveAuthor.onclick=()=>void perform(async()=>{await desktop.setSongAuthor(row.id,author.value);await drawList();},"Could not save the author."); artwork.onclick=()=>void perform(async()=>{await desktop.setSongArtwork(row.id);await drawList();},"Could not save the artwork.");
      const access=document.createElement("select"), saveAccess=document.createElement("button");
      access.setAttribute("aria-label","Song access");
      for(const [value,label] of [["public","Public"],["members","Members"]]){
        const option=document.createElement("option");option.value=value;option.textContent=label;access.append(option);
      }
      const current=row.visibility==="members"?"members":"public";
      access.value=current;saveAccess.type="button";saveAccess.textContent="Change access";
      saveAccess.onclick=()=>void perform(async()=>{
        if(access.value===current)return;
        if(typeof window.LightCityMembers?.changeSongAccess!=="function")throw Error("Refresh Studio to enable access changes.");
        await window.LightCityMembers.changeSongAccess({id:row.id,visibility:access.value,expectedVisibility:current});
        await drawList();
      },"Could not change song access.");
      form.append(input,save,author,saveAuthor,artwork,toggle,state,access,saveAccess);item.append(form);list.append(item);
    }
    listLoaded=true;
  }
  async function perform(fn,error) {
    if(busy)return;
    busy=true;
    actionError="";
    configure.disabled=upload.disabled=refreshButton.disabled=true;
    if(otherUpload)otherUpload.disabled=true;
    try {
      while(polling)await new Promise(resolve=>setTimeout(resolve,50));
      await fn();
    } catch(err) {
      actionError=error+(err?.message?" "+err.message:"");
      status.textContent=actionError;
    } finally {
      busy=false;
      configure.disabled=refreshButton.disabled=false;
      upload.disabled=["running","checking"].includes(lastState);
      if(otherUpload)otherUpload.disabled=upload.disabled;
    }
  }
  async function update() {
    const data=await desktop.getSongUpload();
    const count=data.total ? `${data.completed} of ${data.total} songs uploaded. ` : "";
    status.textContent=actionError || count+(data.failure || labels[data.state] || "Unable to read song upload status.");
    progress.hidden=data.state!=="running" || !data.total;if(data.total){progress.max=data.total;progress.value=data.completed;}
    upload.hidden=data.state==="unconfigured";upload.disabled=["running","checking"].includes(data.state);
    if (otherUpload) {
      otherUpload.hidden = upload.hidden || typeof desktop.uploadSongsFromFolder !== "function";
      otherUpload.disabled = upload.disabled;
    }
    refreshButton.hidden=data.state==="unconfigured";
    const needsList=data.state!=="unconfigured" && !["running","checking"].includes(data.state) && (!listLoaded || lastState==="running");
    lastState=data.state;
    if(needsList)await drawList();
  }
  configure.addEventListener("click",()=>void perform(async()=>{await desktop.configureSongUpload();listLoaded=false;await update();},"Could not select the folders."));
  upload.addEventListener("click",()=>void perform(async()=>{listLoaded=false;status.textContent='Starting song upload…';const result=await desktop.uploadSongs();if(result?.cancelled)actionError='Upload cancelled.';await update();},"Could not start the song upload."));
  otherUpload?.addEventListener("click", () => void perform(async () => {
    listLoaded=false;status.textContent='Choose the folder to upload…';const result=await desktop.uploadSongsFromFolder();if(result?.cancelled)actionError='Upload cancelled.';
    await update();
  }, "Could not upload from the selected folder."));
  refreshButton.addEventListener("click",()=>void perform(async()=>{await drawList();},"Could not load the songs."));
  const refresh=async()=>{
    const view=panel.closest("[data-studio-view]");
    if(busy||polling||view?.hidden||document.getElementById("admin-content")?.hidden)return;
    polling=true;
    try{await update();}catch(err){if(!actionError)status.textContent="Could not check the song upload. "+(err?.message||"");}
    finally{polling=false;}
  };
  const view=panel.closest("[data-studio-view]"), content=document.getElementById("admin-content");
  if(view)new MutationObserver(refresh).observe(view,{attributeFilter:["hidden"]});if(content)new MutationObserver(refresh).observe(content,{attributeFilter:["hidden"]});
  setInterval(refresh,4000);refresh();
}
