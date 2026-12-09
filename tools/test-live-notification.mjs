import { strict as assert } from 'node:assert';
import { liveNotification } from './members/functions/live-notification.mjs';
const data = { title: 'Video', body: 'Teaching' }, id = 'abcdefghijk', now = 1000;
assert.equal(liveNotification(data, id, [{videoId:id, active:true, replay:false, expiresAt:2000}], now).title, '🔴 Video');
for (const feed of [[], [{videoId:id,active:false,expiresAt:2000}], [{videoId:id,active:true,replay:true,expiresAt:2000}], [{videoId:id,active:true,expiresAt:999}], [{videoId:'different00',active:true,expiresAt:2000}]]) assert.deepEqual(liveNotification(data,id,feed,now),data);
assert.equal(liveNotification({title:'🔴 Video'},id,[{videoId:id,active:true,expiresAt:2000}],now).title,'🔴 Video');
console.log('PASS: live marker appears only for the active, unexpired matching broadcast.');
