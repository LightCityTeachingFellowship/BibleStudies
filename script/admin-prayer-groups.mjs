import {
  GROUPS,
  weekOwner,
  dateKey,
  prayerForDate,
} from "./prayer-calendar-core.mjs";
export function setupPrayerAdmin({
  document,
  window,
  api = () => globalThis.LightCityMembers,
} = {}) {
  const panel = document.getElementById("admin-prayer-panel");
  if (!panel) return;
  const get = (id) => document.getElementById(id),
    el = (tag, text, cls) => {
      const n = document.createElement(tag);
      if (text) n.textContent = text;
      if (cls) n.className = cls;
      return n;
    };
  let state = null,
    people = [],
    generation = 0,
    owner = null,
    busy = false,
    dirty = false;
  const status = (text) => (get("admin-prayer-status").textContent = text);
  function input(type, value, attrs = {}) {
    const n = el("input");
    n.type = type;
    if (type === "checkbox") n.checked = value;
    else n.value = value || "";
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    return n;
  }
  function field(text, control) {
    const label = el("label");
    label.append(el("span", text), control);
    return label;
  }
  function select(values, value) {
    const n = el("select");
    for (const [id, name] of values) {
      const o = el("option", name);
      o.value = id;
      n.append(o);
    }
    n.value = value || "";
    return n;
  }
  function render() {
    const config = state.settings,
      rows = state.roster,
      groupOf = (uid) => rows.find((r) => r.uid === uid)?.group;
    const form = get("admin-prayer-form");
    form.replaceChildren();
    const summary = el(
      "p",
      weekOwner(dateKey(Date.now()), config) +
        " owns this week. All times below are Nigeria time.",
      "muted",
    );
    form.append(summary);
    const groups = el("div", "", "studio-prayer-groups");
    for (const group of GROUPS) {
      const card = el("section", "", "studio-prayer-group"),
        heading = el("div", "", "studio-prayer-heading"),
        img = el("img");
      img.src = "/images/prayer-groups/" + group.toLowerCase() + ".png";
      img.alt = group + " insignia";
      heading.append(img, el("h3", group));
      card.append(heading);
      const members = people.filter((p) => groupOf(p.uid) === group),
        leader = select(
          [
            ["", "Choose a leader"],
            ...members.map((p) => [p.uid, p.name || p.email]),
          ],
          config.leaders?.[group]?.uid,
        ),
        phone = input("tel", config.leaders?.[group]?.whatsapp, {
          placeholder: "+234…",
          "aria-label": group + " leader WhatsApp number",
        }),
        time = input("time", config.times[group], { required: "" });
      leader.dataset.leader = group;
      phone.dataset.phone = group;
      time.dataset.time = group;
      leader.onchange = () => {
        phone.value = rows.find((r) => r.uid === leader.value)?.whatsapp || "";
        dirty = true;
      };
      card.append(
        el("p", members.length + " members", "muted"),
        field("Leader ★", leader),
        field("Leader WhatsApp (international format)", phone),
        field("Prayer time in Nigeria", time),
      );
      groups.append(card);
    }
    form.append(groups);
    const settings = el("div", "", "studio-service-grid");
    const anchor = input("date", config.anchorSunday, {
        required: "",
        id: "prayer-anchor",
      }),
      anchorGroup = select(
        GROUPS.map((g) => [g, g]),
        config.anchorGroup,
      );
    anchorGroup.id = "prayer-anchor-group";
    const duration = input("number", config.durationMinutes, {
        min: "15",
        max: "360",
        required: "",
        id: "prayer-duration",
      }),
      weekly = input("time", config.weeklyReminderTime, {
        required: "",
        id: "prayer-weekly-reminder",
      }),
      until = input("date", config.pauseUntil, { id: "prayer-pause-until" }),
      paused = input("checkbox", config.paused, { id: "prayer-paused" }),
      services = input("checkbox", config.serviceReminders, {
        id: "prayer-service-reminders",
      });
    settings.append(
      field("Reference Sunday", anchor),
      field("Group owning that week", anchorGroup),
      field("Prayer announcement duration (minutes)", duration),
      field("Saturday evening reminder (Nigeria time)", weekly),
      field("Pause group prayers and reminders through this date", until),
      field("Keep group prayers and reminders paused until I resume", paused),
      field("Remind church members 30 minutes before services", services),
    );
    form.append(
      settings,
      el(
        "p",
        "Sunday and Tuesday belong to the owner of the week. The following three groups take Thursday, Friday and Saturday. Monday and Wednesday have no group prayers. The announcement uses the duration above; it does not monitor WhatsApp calls.",
        "muted",
      ),
    );
    const actions = el("div", "", "studio-row-actions"),
      save = el("button", "Save prayer settings", "primary");
    save.type = "submit";
    const today = el("button", "Send for today (override pause)");
    today.type = "button";
    today.onclick = async () => {
      if (dirty) {
        status("Save your settings before sending today’s reminder.");
        return;
      }
      if (
        !window.confirm(
          "Send today’s prayer reminder to the scheduled group and allow today’s prayer announcement, even while paused?",
        )
      )
        return;
      today.disabled = true;
      try {
        const result = await api().managePrayerGroups({ action: "today" });
        status("Today’s reminder sent to " + result.group + ".");
        state = await api().managePrayerGroups({ action: "get" });
        render();
      } catch (error) {
        status(error.message || "Could not send. Try again.");
      } finally {
        today.disabled = false;
      }
    };
    actions.append(save, today);
    form.append(actions);
    form.hidden = false;
    const list = get("admin-prayer-members");
    list.replaceChildren();
    for (const person of people) {
      const row = el("div", "", "studio-prayer-member"),
        who = el("div");
      who.append(
        el("strong", person.name || person.email),
        el("small", person.email),
      );
      const assignment = rows.find((r) => r.uid === person.uid),
        group = select(
          [["", "Not assigned"], ...GROUPS.map((g) => [g, g])],
          assignment?.group,
        ),
        phone = input("tel", assignment?.whatsapp, {
          placeholder: "+234…",
          "aria-label": "WhatsApp number for " + (person.name || person.email),
        }),
        saveMember = el("button", "Save member");
      saveMember.type = "button";
      group.setAttribute(
        "aria-label",
        "Prayer group for " + (person.name || person.email),
      );
      saveMember.onclick = async () => {
        if (dirty) {
          status("Save prayer settings before changing member assignments.");
          return;
        }
        saveMember.disabled = true;
        try {
          await api().managePrayerGroups({
            action: "assign",
            uid: person.uid,
            group: group.value || null,
            whatsapp: phone.value.trim(),
          });
          state = await api().managePrayerGroups({ action: "get" });
          render();
          status("Member group updated.");
        } catch (error) {
          status(error.message || "Member could not save.");
          saveMember.disabled = false;
        }
      };
      row.append(
        who,
        field("Prayer group", group),
        field("WhatsApp (optional)", phone),
        saveMember,
      );
      list.append(row);
    }
    if (!people.length)
      list.append(
        el(
          "p",
          "No approved church members found. Members must sign in and complete church registration first.",
        ),
      );
  }
  async function load() {
    if (busy) return;
    busy = true;
    const ticket = ++generation,
      uid = api()?.user?.uid;
    status("Loading prayer groups and members…");
    try {
      await api()?.ready;
      const result = await api().managePrayerGroups({ action: "get" }),
        all = [];
      let pageToken;
      do {
        const page = await api().getAdminUsers(pageToken ? { pageToken } : {});
        all.push(
          ...page.users.filter(
            (p) => p.membership === "active" && p.emailVerified && !p.disabled,
          ),
        );
        pageToken = page.nextPageToken;
      } while (pageToken);
      if (ticket !== generation || uid !== api()?.user?.uid) return;
      owner = uid;
      state = result;
      people = all;
      dirty = false;
      render();
      status(
        "Assign members, choose leaders and save settings. The pause controls below determine when group reminders resume.",
      );
    } catch (error) {
      if (ticket === generation)
        status(error?.message || "Prayer groups could not load. Please retry.");
    } finally {
      if (ticket === generation) busy = false;
    }
  }
  panel.addEventListener("toggle", () => {
    if (panel.open && !state) void load();
  });
  get("admin-prayer-reload").onclick = () => {
    if (dirty && !window.confirm("Discard unsaved prayer settings and reload?"))
      return;
    void load();
  };
  get("admin-prayer-form").addEventListener("input", () => (dirty = true));
  get("admin-prayer-form").onsubmit = async (e) => {
    e.preventDefault();
    if (busy || !state || owner !== api()?.user?.uid) return;
    const config = state.settings,
      values = {
        ...config,
        anchorSunday: get("prayer-anchor").value,
        anchorGroup: get("prayer-anchor-group").value,
        durationMinutes: Number(get("prayer-duration").value),
        weeklyReminderTime: get("prayer-weekly-reminder").value,
        pauseUntil: get("prayer-pause-until").value,
        paused: get("prayer-paused").checked,
        serviceReminders: get("prayer-service-reminders").checked,
        times: {},
        leaders: {},
      };
    for (const group of GROUPS) {
      values.times[group] = panel.querySelector(
        '[data-time="' + group + '"]',
      ).value;
      values.leaders[group] = {
        uid: panel.querySelector('[data-leader="' + group + '"]').value,
        whatsapp: panel
          .querySelector('[data-phone="' + group + '"]')
          .value.trim(),
      };
    }
    busy = true;
    const uid = owner,
      ticket = generation;
    const save = e.submitter;
    if (save) save.disabled = true;
    try {
      await api().managePrayerGroups({
        action: "save",
        settings: values,
        expectedRevision: config.revision,
      });
      if (uid !== api()?.user?.uid || ticket !== generation) return;
      const result = await api().managePrayerGroups({ action: "get" });
      if (uid !== api()?.user?.uid || ticket !== generation) return;
      state = result;
      dirty = false;
      render();
      status("Prayer settings saved. All devices use this schedule.");
    } catch (error) {
      if (ticket === generation)
        status(
          error?.message || "Settings could not save. Your edits are kept.",
        );
    } finally {
      if (ticket === generation) {
        busy = false;
        if (save) save.disabled = false;
      }
    }
  };
  window.addEventListener("lightcity-members-changed", () => {
    if (owner && owner !== api()?.user?.uid) {
      ++generation;
      state = null;
      owner = null;
      people = [];
      busy = false;
      dirty = false;
      get("admin-prayer-form").replaceChildren();
      get("admin-prayer-form").hidden = true;
      get("admin-prayer-members").replaceChildren();
      status("Open this section to load prayer groups.");
    }
  });
  return { load };
}
if (typeof document !== "undefined") setupPrayerAdmin({ document, window });
