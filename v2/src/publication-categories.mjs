export const categoryKey = (value) => {
  const key = String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[-_\s]+/g, "-");
  return key === "angel-of-yahweh" ? "the-angel-of-yahweh" : key;
};
export const categoryLabel = (value) =>
  categoryKey(value) === "the-angel-of-yahweh"
    ? "The Angel of Yahweh"
    : String(value || "").replace(/-/g, " ");
