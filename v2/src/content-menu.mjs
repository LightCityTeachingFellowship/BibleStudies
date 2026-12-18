const paths = {
  offline: '<circle cx="12" cy="12" r="9"/><path d="M12 6v9m-4-4 4 4 4-4"/>',
  download: '<path d="M12 3v12m-4-4 4 4 4-4M5 17v4h14v-4"/>',
  save: '<path d="M6 3h12v18l-6-4-6 4z"/>',
  share: '<path d="M13 5l8 6-8 6v-4c-5 0-8 2-10 6 0-7 3-11 10-11z"/>',
  copy: '<rect x="8" y="3" width="12" height="15" rx="1"/><path d="M4 7v14h12"/>',
  settings:
    '<path d="M12 2 14 4l3-.3 1 2.8 2.8 1 .2 3L23 12l-2 2-.2 3-2.8 1-1 2.8-3-.3L12 23l-2-2.5-3 .3-1-2.8-2.8-1-.2-3L1 12l2-1.5.2-3L6 6.5l1-2.8L10 4z"/><circle cx="12" cy="12" r="3"/>',
  playlist: '<path d="M3 5h14M3 10h14M3 15h9M18 14v8M14 18h8"/>',
  remove: '<path d="M4 7h16M9 7V4h6v3m-9 0 1 13h10l1-13M10 10v7m4-7v7"/>',
};
export function menuButton(document, label, icon, onClick) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "lc-content-menu-action";
  const mark = document.createElement("span");
  mark.className = "lc-content-menu-icon";
  mark.setAttribute("aria-hidden", "true");
  mark.innerHTML =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' +
    paths[icon] +
    "</svg>";
  const text = document.createElement("span");
  text.textContent = label;
  button.append(mark, text);
  if (onClick) button.onclick = onClick;
  return button;
}
