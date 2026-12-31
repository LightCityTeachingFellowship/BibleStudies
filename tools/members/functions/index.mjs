import {createSharedVideoAccess} from "./shared-video-access.mjs";
import {createClips} from './clips.mjs';
import {createSongActivity} from './song-activity.mjs';
import {createCaptionIndexer,newCaptionReplacementIds} from './caption-indexer.mjs';
import {createCaptionSearch} from './caption-search.mjs';
import {createNotificationCenter} from './notification-center.mjs';
import {createAudioArchive} from './audio-archive.mjs';
import {createLearning} from './learning.mjs';
import {syncLearningFiles} from './learning-files.mjs';
import {createLearningAI} from './learning-ai.mjs';
import {createLearningMedia} from './learning-media.mjs';
import {createVideoPrivacy} from './video-privacy.mjs';
import {notifyLearning} from './learning-notifications.mjs';
import {createMemberInvitations} from './member-invitations.mjs';
import {createPrayerCalendar} from './prayer-calendar.mjs';
import {createServiceSchedule} from './service-schedule.mjs';
import {createDesktopLogin} from './studio-desktop.mjs';
import {createPersonalHub} from './personal-hub.mjs';
import {createAdminUsers} from './admin-users.mjs';
import {publishAudioReadyVideo} from './helper-publication.mjs';
import {createStreamReports,notifyStreamReport} from './stream-reports.mjs';
import {createStreamMessages} from './stream-messages.mjs';
import {createStudioTests} from './studio-tests.mjs';
import {syncStudioBackup} from './studio-removal.mjs';
import {createDirectPublishing} from './direct-publishing.mjs';
import {finishDirectPublication} from './direct-notifications.mjs';
import {publicVideoLibrary} from './direct-library.mjs';
import {serveVideoShare} from './video-share.mjs';
import {getMessaging} from 'firebase-admin/messaging';
import {onDocumentWritten} from 'firebase-functions/v2/firestore';
import {onSchedule} from 'firebase-functions/v2/scheduler';
import {githubPublisher,createStudioPublishing,validHelperBearer,markStudioSelection,requireStudioAdmin} from './studio-publishing.mjs';
import { createAdminDashboard } from './admin.mjs';
import { createReadingActivity } from './reading-activity.mjs';
import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { onCall, onRequest, HttpsError } from 'firebase-functions/v2/https';
import { defineSecret, defineString } from 'firebase-functions/params';
import { createMemberHandlers } from './core.mjs';
import { createVideoActivity } from './video-activity.mjs';
import { createAudioSigner, createAudioCredentialCheck, checkAudioLink } from './audio.mjs';
import { createLiveAudio } from './live-audio.mjs';
import { createRecordedCatalog } from './recorded-catalog.mjs';
import { readFileSync } from 'node:fs';
initializeApp();
const registrationCode = defineSecret('CHURCH_REGISTRATION_CODE');
const r2Account = defineString('R2_AUDIO_ACCOUNT_ID');
const r2Bucket = defineString('R2_AUDIO_BUCKET', { default: 'lightcity-audio' });
const r2Access = defineSecret('R2_AUDIO_ACCESS_KEY_ID');
const r2Secret = defineSecret('R2_AUDIO_SECRET_ACCESS_KEY');
const livePlaybackKey = defineSecret('LIVE_AUDIO_PLAYBACK_KEY');
const liveGateway = defineString('LIVE_AUDIO_GATEWAY', { default: 'https://lightcity-live-audio-test.lightcityteachingfellowship.workers.dev' });
const live = createLiveAudio(() => ({ origin: liveGateway.value(), secret: livePlaybackKey.value() }));
const audioConfig = () => ({ accountId: r2Account.value(), bucket: r2Bucket.value(), accessKeyId: r2Access.value(), secretAccessKey: r2Secret.value() });
const audio = {
  credentials: createAudioCredentialCheck(audioConfig),
  check: checkAudioLink,
  catalog: createRecordedCatalog(() => ({ origin: liveGateway.value(), secret: livePlaybackKey.value() }), {
    staticCatalog: JSON.parse(readFileSync(new URL('./audio-catalog.json', import.meta.url), 'utf8')),
    library: async () => { const snapshot = await getFirestore().doc('churchVideoLibrary/current').get(); return snapshot.exists ? snapshot.data()?.videos : null; }
  }),
  sign: createAudioSigner(audioConfig)
};
const handlers = createMemberHandlers({ audio, live, auth: getAuth(), db: getFirestore(), secret: () => registrationCode.value(), fail: HttpsError, stamp: () => FieldValue.serverTimestamp() });
// Browsers must reach the callable handler; it verifies Firebase identity and church membership.
const options = { invoker: 'public', region: 'us-central1', maxInstances: 5, cors: ['https://lightcityfellowship.com', 'https://www.lightcityfellowship.com', 'https://lightcityteachingfellowship.github.io', /^http:\/\/localhost(:\d+)?$/] };
export const registerChurchMember = onCall({ ...options, secrets: [registrationCode] }, handlers.registerChurchMember);
export const getChurchLibrary = onCall(options, handlers.getChurchLibrary);
const sharedVideos=createSharedVideoAccess({db:getFirestore(),auth:getAuth(),fail:HttpsError});
export const getMySharedVideos=onCall(options,sharedVideos.list);
export const redeemSharedVideo=onCall(options,sharedVideos.redeem);
export const linkChurchDevice = onCall(options, handlers.linkChurchDevice);
export const unlinkChurchDevice = onCall(options, handlers.unlinkChurchDevice);

export const registerGoogleChurchMember = onCall({ ...options, secrets: [registrationCode] }, handlers.registerGoogleChurchMember);

export const getChurchAudioArchive = onCall({...options,cors:[...options.cors,'https://auth.lightcityfellowship.com'],secrets:[r2Access,r2Secret]},createAudioArchive(audioConfig,HttpsError,{requireMember:handlers.requireMember,requireAdmin:request=>requireStudioAdmin(request,{auth:getAuth(),emails:()=>adminEmails.value(),fail:HttpsError})}));
export const getChurchAudio = onCall({ ...options, secrets: [r2Access, r2Secret, livePlaybackKey] }, handlers.getChurchAudio);
export const getChurchLiveAudio = onCall({ ...options, secrets: [livePlaybackKey] }, handlers.getChurchLiveAudio);

const songActivity = createSongActivity({auth:getAuth(),db:getFirestore(),fail:HttpsError});
export const getMySongActivity = onCall(options,songActivity.get);
export const updateMySongActivity = onCall(options,songActivity.update);

const activity = createVideoActivity({ auth: getAuth(), db: getFirestore(), fail: HttpsError });
export const getVideoReplacements = onCall(options, activity.getVideoReplacements);
export const getMyVideoActivity = onCall(options, activity.getMyVideoActivity);
export const updateMyVideoActivity = onCall(options, activity.updateMyVideoActivity);

const readingActivity = createReadingActivity({auth:getAuth(),db:getFirestore(),fail:HttpsError,privateCatalog:JSON.parse(readFileSync(new URL('./reading-private-catalog.json',import.meta.url),'utf8')).publications});
export const getMyReadingActivity = onCall(options, readingActivity.getMyReadingActivity);
export const updateMyReadingActivity = onCall(options, readingActivity.updateMyReadingActivity);
const personalHub=createPersonalHub({auth:getAuth(),db:getFirestore(),fail:HttpsError,privateCatalog:JSON.parse(readFileSync(new URL('./reading-private-catalog.json',import.meta.url),'utf8')).publications});
export const getMyStudyCollections=onCall(options,personalHub.collections);
export const updateMyStudyCollections=onCall(options,personalHub.updateCollection);
export const getMyNotificationInbox=onCall(options,personalHub.notifications);
export const updateMyNotificationInbox=onCall(options,personalHub.updateNotifications);

const adminEmails = defineString('CHURCH_ADMIN_EMAILS', { default: 'lightcityteachingfellowship@gmail.com' });
const studioGitHubToken=defineSecret('STUDIO_GITHUB_TOKEN');
const clips=createClips({auth:getAuth(),db:getFirestore(),fail:HttpsError,emails:()=>adminEmails.value()});
export const manageChurchClips=onCall(options,clips.manage);
export const getChurchClips=onCall(options,clips.read);
const captionSearch=createCaptionSearch({auth:getAuth(),db:getFirestore(),fail:HttpsError,emails:()=>adminEmails.value()});
export const manageVideoCaptions=onCall(options,captionSearch.manage);
export const getVideoCaptions=onCall(options,captionSearch.read);
const captionCredentials=defineSecret('YOUTUBE_CAPTIONS_CONNECTION');
const secondCaptionCredentials=defineSecret('YOUTUBE_CAPTIONS_CONNECTION_2');
const captionIndexer=createCaptionIndexer({db:getFirestore(),save:captionSearch.save,credentials:()=>JSON.stringify([JSON.parse(captionCredentials.value()),JSON.parse(secondCaptionCredentials.value())])});
export const indexVideoCaptions=onSchedule({schedule:'every 24 hours',region:'us-central1',serviceAccount:'caption-indexer@perceptive-zoo-424115-j6.iam.gserviceaccount.com',maxInstances:1,timeoutSeconds:900,secrets:[captionCredentials,secondCaptionCredentials]},async()=>{await captionIndexer.run();});
// Replacement uploads receive an early, limited caption check instead of waiting for the daily batch.
export const indexReplacementCaptions=onDocumentWritten({document:'churchVideoLibrary/current',region:'us-central1',serviceAccount:'caption-indexer@perceptive-zoo-424115-j6.iam.gserviceaccount.com',maxInstances:1,timeoutSeconds:180,secrets:[captionCredentials,secondCaptionCredentials]},async event=>{const ids=newCaptionReplacementIds(event.data?.before?.data()?.videos,event.data?.after?.data()?.videos);if(ids.length)await captionIndexer.run({onlyIds:ids,maxItems:2});});
// Captions may be generated after publication. Retry just the replacement queue at a limited rate.
export const retryReplacementCaptions=onSchedule({schedule:'every 60 minutes',region:'us-central1',serviceAccount:'caption-indexer@perceptive-zoo-424115-j6.iam.gserviceaccount.com',maxInstances:1,timeoutSeconds:180,secrets:[captionCredentials,secondCaptionCredentials]},async()=>{await captionIndexer.run({replacementsOnly:true,maxItems:2});});
const learning=createLearning({auth:getAuth(),db:getFirestore(),fail:HttpsError,emails:()=>adminEmails.value(),legacy:JSON.parse(readFileSync(new URL('./quiz-catalog.json',import.meta.url),'utf8'))});
const learningKey=defineSecret('LEARNING_OPENAI_API_KEY');
const learningAI=createLearningAI({auth:getAuth(),db:getFirestore(),fail:HttpsError,emails:()=>adminEmails.value(),apiKey:()=>learningKey.value(),recordings:()=>audio.catalog.registered(),transcode:createLearningMedia(audio.sign)});
export const manageChurchLearningAI=onCall({...options,timeoutSeconds:240,memory:'512MiB',secrets:[learningKey]},learningAI.manage);
export const prepareChurchLearning=onSchedule({schedule:'every 5 minutes',region:'us-central1',maxInstances:1,timeoutSeconds:1800,memory:'2GiB',secrets:[learningKey,r2Access,r2Secret,livePlaybackKey]},learningAI.process);
export const getChurchLearning=onCall(options,learning.read);
export const manageChurchLearning=onCall(options,learning.manage);
export const manageMyChurchQuiz=onCall(options,learning.activity);
export const getChurchQuizLeaderboard=onCall(options,learning.leaderboard);
export const changeChurchVideoPrivacy=onCall(options,createVideoPrivacy({auth:getAuth(),db:getFirestore(),fail:HttpsError,emails:()=>adminEmails.value()}));
export const releaseChurchLearning=onSchedule({schedule:'every 1 minutes',region:'us-central1',maxInstances:1,timeoutSeconds:180,secrets:[studioGitHubToken]},async()=>{const result=await learning.release();await syncLearningFiles({db:getFirestore(),token:()=>studioGitHubToken.value()});return result;});
export const notifyChurchLearning=onDocumentWritten({document:'churchVideoActivity/learning/resources/{id}',region:'us-central1',retry:true,maxInstances:1,timeoutSeconds:120},event=>notifyLearning({id:event.params.id,db:getFirestore(),auth:getAuth(),messaging:getMessaging()}));
export const connectChurchStudioDesktop=onCall({...options,timeoutSeconds:60},createDesktopLogin({auth:getAuth(),db:getFirestore(),fail:HttpsError,emails:()=>adminEmails.value()}));
const streamStatusKey=defineSecret('YOUTUBE_STREAM_STATUS_KEY');
const adminDashboard = createAdminDashboard({ auth:getAuth(), db:getFirestore(), fail:HttpsError, emails:()=>adminEmails.value(), audio:audio.catalog, live, learning, youtubeKey:()=>streamStatusKey.value().trim(),
 privateReadings:JSON.parse(readFileSync(new URL('./reading-private-catalog.json',import.meta.url),'utf8')).publications });
export const getChurchAdminDashboard = onCall({ ...options, secrets:[livePlaybackKey,streamStatusKey] }, adminDashboard);
export const getChurchAdminUsers=onCall(options,createAdminUsers({auth:getAuth(),db:getFirestore(),fail:HttpsError,emails:()=>adminEmails.value()}));
const serviceSchedule=createServiceSchedule({auth:getAuth(),db:getFirestore(),fail:HttpsError,emails:()=>adminEmails.value()});
export const getChurchServiceSchedule=onRequest({...options,cors:true},async(req,res)=>{res.set('Cache-Control','no-store');if(req.method!=='GET'){res.status(405).json({error:'Use GET'});return;}try{res.json(await serviceSchedule.publicSchedule());}catch{res.status(503).json({error:'Service schedule unavailable'});}});
export const manageChurchServiceSchedule=onCall(options,request=>serviceSchedule.manage(request));

const notificationCenter=createNotificationCenter({auth:getAuth(),db:getFirestore(),fail:HttpsError,emails:()=>adminEmails.value(),messaging:getMessaging()});
export const manageChurchNotifications=onCall({...options,timeoutSeconds:180},notificationCenter.manage);
export const sendScheduledChurchNotifications=onSchedule({schedule:'every 1 minutes',region:'us-central1',maxInstances:1,timeoutSeconds:180},notificationCenter.runSchedules);
export const churchNotificationImage=onRequest({region:'us-central1',invoker:'public',maxInstances:5},notificationCenter.image);

const studioGitHub=githubPublisher({token:()=>studioGitHubToken.value()});
const legacyStudioPublishing=createStudioPublishing({auth:getAuth(),db:getFirestore(),fail:HttpsError,emails:()=>adminEmails.value(),github:studioGitHub});
const studioPublishing=createDirectPublishing({auth:getAuth(),db:getFirestore(),fail:HttpsError,emails:()=>adminEmails.value(),live,recordings:()=>audio.catalog.registered()});
const studioTests=createStudioTests({auth:getAuth(),db:getFirestore(),fail:HttpsError,emails:()=>adminEmails.value(),messaging:getMessaging()});
export const manageChurchStudioTest=onCall(options,studioTests.manage);
export const publishChurchStudioVideo=onCall({...options,secrets:[livePlaybackKey,studioGitHubToken],timeoutSeconds:180},request=>request.data?.visibility==='test'?studioTests.publish(request):request.data?.direct===true?studioPublishing.publish(request):legacyStudioPublishing.publish(request));
export const removeChurchStudioVideo=onCall(options,request=>studioPublishing.remove(request));
export const getChurchStudioPublication=onCall({...options,secrets:[livePlaybackKey]},request=>request.data?.visibility==='test'?studioTests.status(request):studioPublishing.status(request));
// Only the trusted local upload helper can read the desired source lists.

export const getStudioHelperLibrary=onRequest({...options,secrets:[studioGitHubToken,livePlaybackKey]},async(req,res)=>{

 res.set('Cache-Control','no-store');
 if(req.method!=='POST'||!validHelperBearer(req.get('authorization'),livePlaybackKey.value())){res.status(403).json({error:'Access denied'});return;}
 try{
  if(req.body?.replaceVideo){
   if(req.body.syncProtocol!==2){res.status(409).json({error:'Update the local list helper before syncing changes.'});return;}
   await studioPublishing.replaceFromHelper(req.body.replaceVideo);
   res.json(await studioPublishing.listState());return;
  }
  if(req.body?.removeVideoId){
   if(req.body.syncProtocol!==2){res.status(409).json({error:'Update the local list helper before syncing removals.'});return;}
   await studioPublishing.removeFromHelper(req.body.removeVideoId,req.body.expectedVersion);
   res.json(await studioPublishing.listState());return;
  }
  if(req.body?.publishReady){
   const id=req.body.publishReady;if(!/^[\w-]{11}$/.test(id)){res.status(400).json({error:'Invalid video ID'});return;}
   res.json(await publishAudioReadyVideo(id,{db:getFirestore(),studio:studioPublishing,recordings:()=>audio.catalog.registered(),kick:()=>studioGitHub.kick()}));
   return;
  }
  const [state,requests]=await Promise.all([studioPublishing.listState(),getFirestore().collection('churchStudioPublications').orderBy('requestedAt','desc').limit(1).get()]);
  res.json({...state,videos:markStudioSelection(state.videos,requests.docs[0]?.data())});
 }catch(error){res.status(error.code==='aborted'?409:503).json({error:error.code==='aborted'?'Video changed; refresh the local lists.':'Source library unavailable'});}
});
export const getPublicVideoLibrary=onCall(options,async()=>({videos:await publicVideoLibrary(getFirestore())}));
export const shareChurchVideo=onRequest({...options,cors:false},(req,res)=>serveVideoShare(req,res,getFirestore()));
export const finishStudioPublication=onDocumentWritten({document:'churchStudioPublications/{videoId}',region:'us-central1',secrets:[studioGitHubToken,livePlaybackKey],retry:true,timeoutSeconds:180,maxInstances:3},async event=>{
  const after=event.data?.after.data(),before=event.data?.before.data();
 if(after?.state==='removed'){
  if(before?.state==='removed'&&before?.operationId===after.operationId)return;
  await syncStudioBackup({id:event.params.videoId,db:getFirestore(),github:studioGitHub});return;
 }
 if(after?.state!=='ready'||before?.state==='ready')return;
 await finishDirectPublication({id:event.params.videoId,db:getFirestore(),auth:getAuth(),messaging:getMessaging(),github:studioGitHub,live});
});
export const checkStudioAudioReady=onSchedule({schedule:'every 1 minutes',region:'us-central1',secrets:[livePlaybackKey],timeoutSeconds:120,maxInstances:1},async()=>{
 const pending=await getFirestore().collection('churchStudioPublications').where('state','==','pending').limit(100).get();
 for(const job of pending.docs.sort((a,b)=>(b.data().requestedAt||0)-(a.data().requestedAt||0)).slice(0,10))try{await studioPublishing.promote(job.id);}catch{console.warn('Studio audio readiness will retry.');}
});
const streamReports=createStreamReports({auth:getAuth(),db:getFirestore(),fail:HttpsError,emails:()=>adminEmails.value(),key:()=>streamStatusKey.value().trim(),live});
export const getChurchStreamStatus=onCall({...options,secrets:[streamStatusKey],timeoutSeconds:20},streamReports.status);
export const reportChurchStreamIssue=onCall({...options,secrets:[streamStatusKey,livePlaybackKey],timeoutSeconds:60},streamReports.submit);
export const getChurchStreamReports=onCall(options,streamReports.inbox);
export const resolveChurchStreamReport=onCall(options,streamReports.resolve);
const streamMessages=createStreamMessages({auth:getAuth(),db:getFirestore(),fail:HttpsError,emails:()=>adminEmails.value()});
export const getChurchStreamMessageTargets=onCall(options,streamMessages.targets);
export const sendChurchStreamMessage=onCall(options,streamMessages.send);
export const getMyChurchStreamMessages=onCall(options,streamMessages.inbox);
export const notifyChurchStreamIssueOnWrite=onDocumentWritten({document:'churchStudioPublications/stream-issues/reports/{reportId}',region:'us-central1',retry:true,timeoutSeconds:120,maxInstances:1},async event=>{
 const after=event.data?.after.data(),before=event.data?.before.data();if(!after||after.resolved||after.delivery!=='pending'||before?.delivery==='pending')return;
 await notifyStreamReport({id:event.params.reportId,db:getFirestore(),auth:getAuth(),messaging:getMessaging(),emails:()=>adminEmails.value()});
});

const prayerCalendar=createPrayerCalendar({auth:getAuth(),db:getFirestore(),fail:HttpsError,emails:()=>adminEmails.value(),messaging:getMessaging(),youtubeKey:()=>streamStatusKey.value().trim(),privateCatalog:JSON.parse(readFileSync(new URL('./reading-private-catalog.json',import.meta.url),'utf8')).publications,recordings:()=>audio.catalog()});
export const getChurchCalendar=onCall({...options,secrets:[livePlaybackKey,streamStatusKey],timeoutSeconds:120},prayerCalendar.calendar);
export const searchChurchCalendar=onCall(options,prayerCalendar.searchEvents);
export const manageChurchCalendarEvents=onCall(options,prayerCalendar.manageEvents);
export const getMyPrayerGroup=onCall(options,prayerCalendar.mine);
export const preparePrayerJoin=onCall(options,prayerCalendar.join);
export const manageChurchPrayerGroups=onCall({...options,timeoutSeconds:120},prayerCalendar.manage);
export const sendChurchPrayerReminders=onSchedule({schedule:'every 1 minutes',region:'us-central1',timeoutSeconds:120,maxInstances:1},prayerCalendar.reminders);
const memberInvitations=createMemberInvitations({db:getFirestore(),auth:getAuth(),fail:HttpsError,emails:()=>adminEmails.value()});
export const manageChurchInvitations=onCall(options,memberInvitations.manage);
export const redeemChurchInvitation=onCall(options,memberInvitations.redeem);
export const getSharedChurchVideo=onCall(options,memberInvitations.sharedVideo);
export const retryChurchStudioPublication=onCall(options,memberInvitations.retryPublication);
