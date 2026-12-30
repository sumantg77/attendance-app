# Class attendance

1. Create a Firebase project. Turn on Authentication > Email/Password and create a Firestore database.
2. Add a Web app and paste its config into js/firebase.js.
3. Paste firestore.rules into Firestore > Rules and publish.
4. Teacher: add the user in Authentication > Users, copy the UID, then create a Firestore document admins/{UID} (any field).
5. In this folder run: npx serve .


## Classroom-scoped Class Teacher student management update

- Class Teachers and users with the `both` role load only their assigned classroom in the class dashboard. The Add Student classroom fields are preselected and locked.
- Class Teachers can create, update and delete student records only in their assigned classroom. Classroom creation, renaming and deletion remain Admin-only.
- Class Teachers can update only the assigned classroom's `batches` field, which the existing student workflow needs.
- Subject Teachers and users with the `both` role retain the existing subject-attendance student-read access. Attendance rules and the subject attendance UI are otherwise unchanged.
- The Admin teacher form now saves `className` and `division` alongside `classRoom` so Firestore can securely authorize classroom-specific student queries.

### Required migration for existing Class Teacher accounts

Before deploying the new Firestore rules, an Admin must open each existing Class Teacher (and each `both` account) in the Admin page, verify the assigned classroom, and click **Save changes**. This writes the new `className` and `division` fields into that teacher's `admins/{UID}` record. New teacher accounts created through the Admin page receive these fields automatically.

### Safe rollout

1. Test the website files using a separate Firebase test project first. The existing `js/firebase.js` still points to the configured Firebase project; changing only the website folder does not create a test database.
2. Test teacher access and student changes with test accounts and test student records.
3. Deploy the new `firestore.rules` only after the tests pass. Do not publish rules to production without testing.
