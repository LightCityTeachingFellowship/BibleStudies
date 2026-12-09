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
