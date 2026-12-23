# Balaji Milk Delivery

One web app for phones and computers. Installable ("Add to Home screen").

- Delivery boy signs in with mobile number or email + password: start route, mark delivered, sound alarm for missed customers, profile with route, salary and help.
- Admin: today's progress, routes and assignment, customers (flat or house, milk type, quantity), delivery boys, help details.

Data is in Firebase project `balajimilk-deliverypartner`.

## Setup
1. Firebase Authentication: enable Email/Password.
2. Publish `firestore.rules` in Firestore Database > Rules.
3. For an admin, add Firestore document `admins/<User UID>` with a `name` field. An admin can sign in with email, or with a mobile number if the Authentication user is `<10 digits>@balaji.app`.

## Host
No build step. The site is the `public` folder.

- Firebase Hosting: `firebase deploy --only hosting --project balajimilk-deliverypartner`
- Vercel: import the repository, preset "Other", output directory `public`. Vercel's free Hobby plan is for non-commercial use only.

## Limits
- In-app alarms work while the app is open. When it is closed, push reminders use the phone's own notification sound.
- Each delivery boy has one route at a time.

## Push reminders
1. Firebase > Project settings > Cloud Messaging > Web Push certificates: generate a key pair and paste the public key in the app (Settings > Web push key).
2. Firebase > Project settings > Service accounts: generate a private key. Put the whole file in the Vercel variable `FIREBASE_SERVICE_ACCOUNT` (never commit it).
3. Add the Vercel variable `CRON_SECRET` (a long random text) and redeploy.
4. On cron-job.org, call `https://<your-site>/api/remind` every 5 minutes with the header `Authorization: Bearer <CRON_SECRET>`.
