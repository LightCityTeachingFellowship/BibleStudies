export function nextSong(rows, id, {repeat = "off", direction = 1} = {}) {
  const index = rows.findIndex(row => row.id === id);
  if (index < 0 || !rows.length) return null;
  const next = index + direction;
  if (next >= 0 && next < rows.length) return rows[next];
  return repeat === "all" ? rows[(next + rows.length) % rows.length] : null;
}


// One queue for the listening session, shared across track changes.
export function createSongShuffle(random = Math.random) {
  let history = [];
  let cursor = -1;
  let played = new Set();

  function reset() {
    history = [];
    cursor = -1;
    played = new Set();
  }

  function next(rows, id, { repeat = "off", direction = 1 } = {}) {
    const tracks = new Map(rows.map(row => [row.id, row]));
    if (!tracks.has(id)) return null;
    if (history[cursor] !== id) {
      history.splice(cursor + 1);
      history.push(id);
      cursor = history.length - 1;
      played.add(id);
    }
    for (let index = cursor + direction; index >= 0 && index < history.length; index += direction) {
      const track = tracks.get(history[index]);
      if (track) {
        cursor = index;
        return track;
      }
    }
    if (direction < 0) return null;

    let remaining = [...tracks.values()].filter(track => !played.has(track.id));
    if (!remaining.length && repeat === "all") {
      played.clear();
      played.add(id);
      remaining = [...tracks.values()].filter(track => track.id !== id || tracks.size === 1);
    }
    const track = remaining[Math.floor(random() * remaining.length)];
    if (!track) return null;
    played.add(track.id);
    history.splice(cursor + 1);
    history.push(track.id);
    cursor = history.length - 1;
    return track;
  }

  return { next, reset };
}
