const get = (id) => document.getElementById(id),
  api = () => globalThis.LightCityMembers;
const names = {
  video: "New video",
  article: "New article",
  summary: "New summary",
  quiz: "New quiz",
  learning: "Study resource",
  prayerMorning: "Prayer group — morning",
  prayerToday: "Prayer group — manual reminder",
  prayerStarting: "Prayer group — starting",
  prayerWeek: "Prayer group — new week",
  service: "Service days - before the service",
  communion: "Communion reminder",
  streamReport: "Studio stream report",
};
let templates = {},
  defaults = {},
  owner = null,
  serviceReminderMinutes = 30;
function show() {
  get("notice-service-timing").hidden = get("notice-type").value !== "service";
  get("notice-service-minutes").value = serviceReminderMinutes;
  const type = get("notice-type").value,
    base = defaults[type] || [],
    saved = templates[type] || {};
  get("notice-title").value = saved.title || base[0] || "";
  get("notice-body").value = saved.body || base[1] || "";
  get("notice-image").value = saved.image || "";
  get("notice-file").value = "";
  const vars = [
    ...new Set(
      ((base[0] || "") + " " + (base[1] || "")).match(/\{[A-Za-z]+\}/g) || [],
    ),
  ];
  get("notice-help").textContent = vars.length
    ? "Available placeholders: " + vars.join(", ")
    : "";
}
async function load() {
  try {
    await api()?.ready;
    const uid = api()?.user?.uid;
    if (!uid || uid === owner) return;
    const data = await api().manageNotifications({ action: "get" });
    if (api()?.user?.uid !== uid) return;
    owner = uid;
    templates = data.templates || {};
    defaults = data.types || {};
    serviceReminderMinutes = data.serviceReminderMinutes ?? 30;
    renderGroups(data.prayerGroupImages || {});
    renderServices(data.serviceImages || {});
    const select = get("notice-type");
    select.replaceChildren();
    for (const key of Object.keys(names)) {
      if (!defaults[key]) continue;
      const option = document.createElement("option");
      option.value = key;
      option.textContent = names[key];
      select.append(option);
    }
    show();
  } catch (e) {
    get("notice-status").textContent =
      e.message || "Unable to load notification settings.";
  }
}
async function image(fileId, urlId) {
  const file = get(fileId).files[0];
  if (!file) return get(urlId).value.trim();
  if (
    file.size > 400000 ||
    !["image/png", "image/jpeg", "image/webp"].includes(file.type)
  )
    throw Error("Choose a PNG, JPEG or WebP image smaller than 400 KB.");
  const raw = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(Error("Could not read image."));
    reader.onload = () => resolve(String(reader.result).split(",")[1]);
    reader.readAsDataURL(file);
  });
  const result = await api().manageNotifications({
    action: "image",
    base64: raw,
  });
  get(urlId).value = result.url;
  get(fileId).value = "";
  return result.url;
}
get("notice-type").addEventListener("change", show);
get("notice-save").addEventListener("click", async (event) => {
  const status = get("notice-status"),
    button = event.currentTarget;
  button.disabled = true;
  status.textContent = "Saving…";
  try {
    const type = get("notice-type").value;
    if (
      type === "service" &&
      (!get("notice-service-minutes").value ||
        !get("notice-service-minutes").checkValidity())
    )
      throw Error("Choose a valid number of minutes before the service.");
    const template = {
      title: get("notice-title").value,
      body: get("notice-body").value,
      image: await image("notice-file", "notice-image"),
    };
    await api().manageNotifications({ action: "save", type, template });
    if (type === "service") {
      const minutes = Number(get("notice-service-minutes").value);
      await api().manageNotifications({
        action: "saveServiceReminder",
        minutes,
      });
      serviceReminderMinutes = minutes;
    }
    templates[type] = template;
    status.textContent = "Saved for future notifications.";
  } catch (e) {
    status.textContent = e.message || "Could not save.";
  } finally {
    button.disabled = false;
  }
});
get("custom-send").addEventListener("click", async (event) => {
  const audience = get("custom-audience").value,
    label =
      audience === "public"
        ? "everyone with notifications enabled"
        : "signed-in members with notifications enabled";
  if (!window.confirm("Send this notification to " + label + "?")) return;
  const status = get("custom-status"),
    button = event.currentTarget;
  button.disabled = true;
  status.textContent = "Sending…";
  try {
    const id = crypto.randomUUID(),
      result = await api().manageNotifications({
        action: "send",
        id,
        audience,
        title: get("custom-title").value,
        body: get("custom-body").value,
        url: get("custom-url").value,
        image: await image("custom-file", "custom-image"),
      });
    status.textContent = `Accepted by notification service: ${result.accepted}. Failed: ${result.failed}. Delivery to each device is not guaranteed.`;
  } catch (e) {
    status.textContent = e.message || "Could not send the notification.";
  } finally {
    button.disabled = false;
  }
});
window.addEventListener("lightcity-members-changed", () => {
  if (api()?.user?.uid !== owner) {
    owner = null;
    void load();
  }
});
void load();
function renderGroups(saved) {
  const root = get("notice-groups");
  root.replaceChildren();
  for (const group of ["MAN", "OX", "LION", "EAGLE"]) {
    const card = document.createElement("article");
    card.className = "notice-group-card";
    const header = document.createElement("div");
    header.className = "notice-group-heading";
    const preview = document.createElement("img");
    preview.alt = "";
    const title = document.createElement("strong");
    title.textContent = group;
    const name = group.toLowerCase(),
      fallback = "/images/prayer-groups/" + name + ".png";
    preview.src = saved[group] || fallback;
    header.append(preview, title);
    const linkLabel = document.createElement("label");
    linkLabel.textContent = "Image link";
    const link = document.createElement("input");
    link.id = "group-image-" + name;
    link.type = "url";
    link.placeholder = "Use original group image";
    link.value = saved[group] || "";
    linkLabel.append(link);
    const uploadLabel = document.createElement("label");
    uploadLabel.textContent = "Upload an image";
    const upload = document.createElement("input");
    upload.id = "group-file-" + name;
    upload.type = "file";
    upload.accept = "image/png,image/jpeg,image/webp";
    uploadLabel.append(upload);
    const save = document.createElement("button");
    save.type = "button";
    save.textContent = "Save image";
    save.onclick = async () => {
      const status = get("notice-group-status");
      save.disabled = true;
      status.textContent = "Saving " + group + " image…";
      try {
        const url = await image(upload.id, link.id);
        await api().manageNotifications({
          action: "saveGroupImage",
          group,
          image: url,
        });
        saved[group] = url;
        preview.src = url || fallback;
        status.textContent =
          group + " image saved for future prayer notifications.";
      } catch (e) {
        status.textContent = e.message || "Could not save image.";
      } finally {
        save.disabled = false;
      }
    };
    card.append(header, linkLabel, uploadLabel, save);
    root.append(card);
  }
}
function setupScheduledNotifications() {
  const custom = get("custom-send").closest("section"),
    section = document.createElement("section");
  section.className = "studio-panel notice-panel";
  section.innerHTML =
    '<span class="notice-eyebrow">SCHEDULED ALERTS</span><h2>Schedule a notification</h2><p>Use the title, message, audience, page and image from the custom notification above. Existing event alerts continue as usual. Times are in Nigeria.</p><label>Repeat <select id="notice-frequency"><option value="once">Once</option><option value="daily">Daily</option><option value="weekly">Weekly</option><option value="monthly">Monthly</option></select></label><label>Start date <input id="notice-start" type="date"></label><label>Time in Nigeria <input id="notice-time" type="time"></label><label>End date (optional) <input id="notice-end" type="date"></label><button type="button" id="notice-schedule-save">Schedule notification</button><p id="notice-schedule-status" role="status"></p><div id="notice-schedules"></div>';
  custom.after(section);
  const status = get("notice-schedule-status");
  get("notice-schedule-save").onclick = async (event) => {
    const b = event.currentTarget;
    b.disabled = true;
    try {
      const schedule = {
        frequency: get("notice-frequency").value,
        startDate: get("notice-start").value,
        time: get("notice-time").value,
        endDate: get("notice-end").value,
      };
      await api().manageNotifications({
        action: "createSchedule",
        schedule,
        audience: get("custom-audience").value,
        title: get("custom-title").value,
        body: get("custom-body").value,
        url: get("custom-url").value,
        image: await image("custom-file", "custom-image"),
      });
      status.textContent = "Notification scheduled.";
      await loadSchedules();
    } catch (e) {
      status.textContent = e.message || "Could not schedule notification.";
    } finally {
      b.disabled = false;
    }
  };
}
async function loadSchedules() {
  const root = get("notice-schedules");
  if (!root || !api()?.user) return;
  try {
    const data = await api().manageNotifications({ action: "listSchedules" });
    root.replaceChildren();
    for (const item of data.schedules || []) {
      const row = document.createElement("article");
      row.className = "notice-schedule-row";
      const info = document.createElement("div"),
        heading = document.createElement("strong"),
        detail = document.createElement("p");
      heading.textContent = item.title;
      detail.textContent = [
        item.frequency,
        item.startDate,
        item.time + " Nigeria time",
        item.endDate ? "until " + item.endDate : "",
        item.audience === "members" ? "Members only" : "Everyone",
        item.lastResult === "failed"
          ? "Last delivery failed: " + (item.lastError || "check settings")
          : "",
      ]
        .filter(Boolean)
        .join(" · ");
      info.append(heading, detail);
      const stop = document.createElement("button");
      stop.type = "button";
      stop.textContent = "Stop schedule";
      stop.onclick = async () => {
        if (!confirm("Stop this notification schedule?")) return;
        stop.disabled = true;
        try {
          await api().manageNotifications({
            action: "stopSchedule",
            id: item.id,
          });
          await loadSchedules();
        } catch (e) {
          get("notice-schedule-status").textContent = e.message;
          stop.disabled = false;
        }
      };
      row.append(info, stop);
      root.append(row);
    }
  } catch {
    get("notice-schedule-status").textContent = "Could not load schedules.";
  }
}
setupScheduledNotifications();
window.addEventListener(
  "lightcity-members-changed",
  () => void loadSchedules(),
);
void loadSchedules();

function renderServices(saved) {
  const root = get('notice-services');
  root.replaceChildren();
  for (const [key, name, filename] of [['sunday','Sunday Fellowship','sunday-fellowship'],['bible','Bible Study','bible-study'],['prayer','Prayer Meeting','prayer-meeting']]) {
    const card = document.createElement('article'); card.className = 'notice-group-card';
    const header = document.createElement('div'); header.className = 'notice-group-heading';
    const preview = document.createElement('img'); preview.alt = ''; const fallback = '/images/service-reminders/' + filename + '.png'; preview.src = saved[key] || fallback;
    const title = document.createElement('strong'); title.textContent = name; header.append(preview,title);
    const label = document.createElement('label'); label.textContent = 'Image link'; const link = document.createElement('input'); link.type = 'url'; link.placeholder = 'Use original thumbnail'; link.value = saved[key] || ''; label.append(link);
    const uploadLabel = document.createElement('label'); uploadLabel.textContent = 'Upload an image'; const upload = document.createElement('input'); upload.type = 'file'; upload.accept = 'image/png,image/jpeg,image/webp'; uploadLabel.append(upload);
    const save = document.createElement('button'); save.type = 'button'; save.textContent = 'Save image';
    save.onclick = async () => {
      const status = get('notice-service-image-status'); save.disabled = true; status.textContent = 'Saving ' + name + ' image…';
      try {
        let url = link.value.trim(); const file = upload.files[0];
        if (file) {
          if (!['image/png','image/jpeg','image/webp'].includes(file.type)) throw Error('Choose a PNG, JPEG or WebP image.');
          const bitmap = await createImageBitmap(file); const canvas = document.createElement('canvas'); const scale = Math.min(1, 1280 / bitmap.width, 720 / bitmap.height); canvas.width = Math.max(1,Math.round(bitmap.width * scale)); canvas.height = Math.max(1,Math.round(bitmap.height * scale)); canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height); bitmap.close();
          const raw = canvas.toDataURL('image/jpeg',0.78).split(',')[1]; if (raw.length > 530000) throw Error('This image is too large. Please choose a smaller image.');
          url = (await api().manageNotifications({action:'image',base64:raw})).url;
        }
        await api().manageNotifications({action:'saveServiceImage',service:key,image:url}); saved[key]=url; link.value=url; upload.value=''; preview.src=url||fallback; status.textContent=name + ' image saved for future reminders.';
      } catch(e) { status.textContent=e.message || 'Could not save image.'; } finally { save.disabled=false; }
    };
    card.append(header,label,uploadLabel,save); root.append(card);
  }
}
