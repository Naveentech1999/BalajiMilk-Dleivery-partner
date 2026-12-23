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
- Alarms are sounds inside the app, so they ring only while the app is open. There are no phone notifications.
- Each delivery boy has one route at a time.
