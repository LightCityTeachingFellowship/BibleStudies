---
layout: default
title: LightCity Teaching Fellowship Privacy Policy
permalink: /privacy-policy/
---

# LightCity Teaching Fellowship Privacy Policy

This policy applies to the LightCity Teaching Fellowship website, app, and Studio.

## Information LightCity collects and why

**Google sign-in.** When you sign in, Firebase Authentication provides a user ID and account information such as your email address, display name and profile photo when available. LightCity uses this information to identify your account, display your profile and check access to member content and Studio. LightCity does not receive your Google password.

**Library activity.** LightCity stores saved items, playlists, playback history, playback position and reading progress associated with your account to provide My Library and Continue features. Some settings and offline downloads are stored on your device.

**Notifications.** If you enable notifications, LightCity stores a device or browser notification token to deliver updates and reminders. You can disable notifications in your browser or device settings.

## Google and YouTube data used by Studio

Authorized LightCity channel managers can connect a YouTube channel through Google OAuth. The caption service uses the channel identifier, video identifiers, caption track metadata and caption text with timestamps to find, retrieve and index captions for LightCity recordings. This lets viewers search spoken words and jump to a matching time. LightCity uses channel authorization for its Studio operations. Channel credentials are not distributed to viewers.

The server-side caption worker stores the channel refresh credentials in Google Cloud Secret Manager. It exchanges them with Google for temporary access tokens when it checks YouTube for captions. LightCity stores indexed caption text and timestamps in Cloud Firestore. Its caption service checks video access before returning captions for member-only content.

LightCity's use and transfer of information received from Google APIs follows the [Google API Services User Data Policy](https://developers.google.com/terms/api-services-user-data-policy), including its Limited Use requirements.

## Service providers and access

LightCity uses Google Firebase and Google Cloud for authentication, storing and processing app data, keeping server credentials, and delivering notifications. The caption service exchanges authorization and caption requests with Google and YouTube. Viewers receive searchable caption text and timestamps for recordings they can access.

LightCity embeds YouTube videos. When you use the embedded player, Google may receive information about your device and interactions under the [Google Privacy Policy](https://policies.google.com/privacy).

## Retention, revocation and deletion

LightCity keeps account and activity records to support the services described above. There is currently no fixed retention period for those records. You can remove saved items and history through My Library where those controls are available.

Channel managers can revoke LightCity's YouTube access from their [Google Account connections](https://myaccount.google.com/connections). Revoking access stops future authorized requests using that connection. It does not automatically remove captions already indexed by LightCity. For removal of stored authorization or indexed captions, contact LightCity.

To ask what information LightCity holds about you or request deletion of your account and associated data, email [lightcityteachingfellowship@gmail.com](mailto:lightcityteachingfellowship@gmail.com). Include the email address associated with your account so LightCity can locate the records.
