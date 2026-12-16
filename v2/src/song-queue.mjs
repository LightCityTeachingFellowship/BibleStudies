export function nextSong(rows, id, {shuffle = false, repeat = "off", direction = 1, random = Math.random} = {}) {
  const index = rows.findIndex(row => row.id === id);
  if (index < 0 || !rows.length) return null;
  if (shuffle && rows.length > 1) {
    const others = rows.filter(row => row.id !== id);
    return others[Math.floor(random() * others.length)] || null;
  }
  const next = index + direction;
  if (next >= 0 && next < rows.length) return rows[next];
  return repeat === "all" ? rows[(next + rows.length) % rows.length] : null;
}
