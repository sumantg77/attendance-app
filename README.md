# Class attendance

1. Create a Firebase project. Turn on Authentication > Email/Password and create a Firestore database.
2. Add a Web app and paste its config into js/firebase.js.
3. Paste firestore.rules into Firestore > Rules and publish.
4. Teacher: add the user in Authentication > Users, copy the UID, then create a Firestore document admins/{UID} (any field).
5. In this folder run: npx serve .
