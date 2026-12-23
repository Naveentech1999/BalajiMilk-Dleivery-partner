# Balaji Milk Delivery

One web app for phones and computers. Installable ("Add to Home screen").

- Delivery boy signs in with mobile number + password: route, progress tracker, navigation, missed delivery alert.
- Admin signs in with email + password: today's progress, customers, delivery boys, routes.

Data is in Firebase project `bd-deliverypartner`.

## Setup
1. Firebase Authentication: enable Email/Password.
2. Publish `firestore.rules` in Firestore Database > Rules.
3. For an admin, add Firestore document `admins/<User UID>` with a `name` field.

## Host
No build step. The site is the `public` folder.

- Firebase Hosting: `firebase deploy --only hosting --project bd-deliverypartner`
- Vercel: import the repository, preset "Other", output directory `public`. Vercel's free Hobby plan is for non-commercial use only.

## Limits
- The cut-off reminder shows only while the app is open. There are no push notifications.
