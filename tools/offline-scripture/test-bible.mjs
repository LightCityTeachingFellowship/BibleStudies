import assert from 'node:assert/strict';
import {loadBible,findReferences} from './bible.mjs';
const bible=await loadBible(new URL('../../bibles/KJV.json',import.meta.url));
for(const [spoken,expected] of [['John 1:1','John 1:1'],['Romans chapter eight verse one','Romans 8:1'],['first Corinthians chapter thirteen verse four','I Corinthians 13:4']])assert.equal(findReferences(spoken,bible)[0]?.reference,expected);
assert.equal(findReferences('John 999:1',bible).length,0);
assert.match(findReferences('John 1:1',bible)[0].lines[0].text,/In the beginning was the Word/);
console.log('PASS: offline KJV references, spoken numbers, numbered books, invalid chapters and verse text.');
