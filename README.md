# Balaji Milk admin

Admin page for adding delivery customers and their milk orders. Saves to Firestore (project bd-deliverypartner).

- `public/index.html`: the page
- `firestore.rules`: publish in Firebase console > Firestore Database > Rules

Sign in with an email/password user whose UID has a document in the `admins` collection.

## Host
Firebase Hosting: `firebase deploy --only hosting --project bd-deliverypartner`

Vercel: import this repository, preset "Other", output directory `public`. The free Hobby plan is for non-commercial use only.
