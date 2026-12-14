import assert from 'node:assert/strict';
import {familyPrayerForDate, prayerForDate, DEFAULT_PRAYER_SETTINGS} from '../script/prayer-calendar-core.mjs';
assert.equal(familyPrayerForDate('2026-08-01'),null);
for (const [date, family, round] of [
 ['2026-08-02','The Aharone Family',1],['2026-08-08','The Aharone Family',1],
 ['2026-12-05','Sister Ayo Sunmola',1],['2026-12-06','The Aharone Family',2],
 ['2026-12-13','The Richard Akinwale Family',2],['2026-12-19','The Richard Akinwale Family',2],
 ['2026-12-20','The Cyril Benjamin Family',2]]) {
 const row=familyPrayerForDate(date);assert.equal(row.family,family,date);assert.equal(row.round,round,date);
}
assert.equal(prayerForDate('2026-12-15',DEFAULT_PRAYER_SETTINGS).family,'The Richard Akinwale Family');
console.log('Family prayer rotation boundaries and current week passed.');
