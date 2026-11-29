import assert from 'node:assert/strict';
import {shouldStopMiniOnRoute as stops} from '../v2/src/application.mjs';
assert.equal(stops('/v2/watch','/v2/articles',false),true);
assert.equal(stops('/v2/audio','/v2/videos',false),true);
assert.equal(stops('/v2/videos','/v2/watch',false),false,'Opening the full player retains playback');
assert.equal(stops('/v2/watch','/v2/articles',true),false);
assert.equal(stops('/v2/watch','/v2/watch',false),false);
console.log('PASS: mini-player route behavior and full-player handoff.');
