const host = document.getElementById("admin-users-panel");
if (host) {
  const make = (tag, text) => {
      const n = document.createElement(tag);
      if (text) n.textContent = text;
      return n;
    },
    box = make("section"),
    heading = make("h3", "Invite a church member"),
    description = make(
      "p",
      "Send a private invitation. They choose their Google account and join without a registration code.",
    ),
    label = make("label", "Invitation expires after "),
    days = make("select"),
    create = make("button", "Create invitation"),
    status = make("p"),
    output = make("input"),
    copy = make("button", "Copy invitation link"),
    revoke = make("button", "Revoke this invitation");
  box.className = "studio-panel";
  status.setAttribute("role", "status");
  for (const value of [1, 7, 30]) {
    const option = make("option", value + " day" + (value === 1 ? "" : "s"));
    option.value = String(value);
    option.selected = value === 7;
    days.append(option);
  }
  const uses = make("input"),
    useLabel = make("label", " Maximum people ");
  uses.type = "number";
  uses.min = "1";
  uses.max = "50";
  uses.value = "10";
  useLabel.append(uses);
  label.append(days);
  output.readOnly = true;
  output.setAttribute("aria-label", "Private member invitation link");
  output.style.width = "100%";
  output.hidden = copy.hidden = revoke.hidden = true;
  for (const b of [create, copy, revoke]) b.type = "button";
  box.append(
    heading,
    description,
    label,
    useLabel,
    create,
    status,
    output,
    copy,
    revoke,
  );
  host.append(box);
  let invitation;
  create.onclick = async () => {
    create.disabled = true;
    try {
      await LightCityMembers.ready;
      const result = await LightCityMembers.manageInvitations({
        action: "create",
        days: Number(days.value),
        maxUses: Number(uses.value),
      });
      invitation = result;
      output.value = result.url;
      output.hidden = copy.hidden = revoke.hidden = false;
      status.textContent =
        "Household invitation ready. Expires " +
        new Date(result.expiresAt).toLocaleString() +
        ".";
    } catch (error) {
      status.textContent = error.message || "Could not create the invitation.";
    } finally {
      create.disabled = false;
    }
  };
  copy.onclick = async () => {
    try {
      await navigator.clipboard.writeText(output.value);
      status.textContent =
        "Invitation copied. Send it privately to the person joining.";
    } catch {
      output.focus();
      output.select();
      status.textContent = "Select and copy the invitation above.";
    }
  };
  revoke.onclick = async () => {
    if (!invitation) return;
    revoke.disabled = true;
    try {
      await LightCityMembers.manageInvitations({
        action: "revoke",
        id: invitation.id,
      });
      output.value = "";
      output.hidden = copy.hidden = revoke.hidden = true;
      invitation = null;
      status.textContent = "Invitation revoked.";
    } catch (error) {
      status.textContent = error.message;
    } finally {
      revoke.disabled = false;
    }
  };
  window.addEventListener("lightcity-members-changed", () => {
    output.value = "";
    output.hidden = copy.hidden = revoke.hidden = true;
    invitation = null;
    status.textContent = "";
  });
}
