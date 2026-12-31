import assert from "node:assert/strict";
import { relatedResources, rankRelatedCandidates } from "../../script/study-core.mjs";
const current = { id: "current", title: "Holy Spirit power love" };
const readings = Array.from({length: 12}, (_, i) => ({ id: `r${i}`, title: "Holy Spirit power love", url: `/r${i}` }));
const videos = new Map(Array.from({length: 12}, (_, i) => [`v${i}`, "Holy Spirit power love"]));
const matched = relatedResources(current, readings, videos);
assert.equal(matched.reading.length, 12);
assert.equal(matched.media.length, 12);
const ranked = rankRelatedCandidates([
  {type: "archive", score: 20, id: "archive"},
  {type: "reading", score: 11, id: "reading"},
  {type: "video", score: 12, id: "video"},
  {type: "video", score: 2, id: "weak"},
]);
assert.deepEqual(ranked.map(x => x.id), ["video", "reading", "archive", "weak"]);
const closest = relatedResources(current, [{id:"close", title:"Holy Spirit power love"}, {id:"distant", title:"Holy Spirit distant topic"}], new Map());
assert.equal(closest.reading[0].entry.id, "close");
console.log("PASS: unlimited matches, title relevance, mixed resource ranking and lower archive priority.");

const worship = { id: "current", title: "Worship&Prayers - LightCity Sunday Fellowship || Sun, Dec 27, 2026." };
const recurring = new Map(Array.from({ length: 45 }, (_, i) => [
  `w${i}`, "Worship and Prayers - LightCity Sunday Fellowship || Sun, Dec 13, 2026.",
]));
recurring.set("companion", "Acts of Righteousness - LightCity Sunday Fellowship || Sun, Dec 27, 2026.");
recurring.set("archive", "Galatians 4 (Prayers)");
const worshipResults = rankRelatedCandidates(
  relatedResources(worship, [], recurring).media.filter(row => row.id !== "archive")
    .map(row => ({ ...row, type: "video" }))
    .concat({ id: "archive", type: "archive", reason: "title", score: 80 }),
);
assert.equal(worshipResults.length, 47);
assert.equal(worshipResults[0].id, "companion");
assert.equal(worshipResults.at(-1).id, "archive");
assert.ok(worshipResults.slice(1, -1).every(row => row.exactTopic));
console.log("PASS: all recurring Worship and Prayers videos rank ahead of older audio, with the same-day companion first.");
