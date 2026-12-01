import assert from 'node:assert/strict';
import {parseClipTranscript} from './clip-transcript.mjs';
assert.deepEqual(parseClipTranscript('WEBVTT\n\n00:00:01.000 --> 00:00:03.500\n<v Speaker>Hello &amp; welcome</v>\n\n00:00:03.000 --> 00:00:04.000\nHello &amp; welcome\n\n00:01:00.100 --> 00:01:02.000 align:start\nA new thought\n'),[{start:1,end:4,text:'Hello & welcome'},{start:60.1,end:62,text:'A new thought'}]);
assert.throws(()=>parseClipTranscript('not captions'),/WebVTT/);
assert.throws(()=>parseClipTranscript('WEBVTT\n\n00:00:03.000 --> 00:00:02.000\nNo\n'),/No timestamped/);
console.log('Timed transcript parsing passed.');
