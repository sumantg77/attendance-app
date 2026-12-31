# Class attendance

1. Create a Firebase project. Turn on Authentication > Email/Password and create a Firestore database.
2. Add a Web app and paste its config into js/firebase.js.
3. Paste firestore.rules into Firestore > Rules and publish.
4. Teacher: add the user in Authentication > Users, copy the UID, then create a Firestore document admins/{UID} (any field).
5. In this folder run: npx serve .


## Classroom-scoped Class Teacher student management update

- Class Teachers and users with the `both` role load only their assigned classroom in the class dashboard. In Add Student, course, branch, year and division are hidden; the teacher enters only the student's batch (when configured), roll number and name.
- Class Teachers can create, update and delete student records only in their assigned classroom. Classroom creation and batch setup are Admin-only.
- Each classroom document has its own `batches` array. Admins set it when creating a classroom or later under **Manage classroom batches**. Teachers see only the batches configured for their assigned classroom; there are no shared B1/B2/B3 defaults.
- Timetable practical fields and Quick Fill use the selected classroom's own batch list.
- Subject Teachers and users with the `both` role retain the existing subject-attendance student-read access. Attendance rules and the subject attendance UI are otherwise unchanged.
- The Admin teacher form now saves `className` and `division` alongside `classRoom` so Firestore can securely authorize classroom-specific student queries.

### Required migration for existing Class Teacher accounts

Before deploying the new Firestore rules, an Admin must open each existing Class Teacher (and each `both` account) in the Admin page, verify the assigned classroom, and click **Save changes**. This writes the new `className` and `division` fields into that teacher's `admins/{UID}` record. New teacher accounts created through the Admin page receive these fields automatically.

### Safe rollout

1. Test the website files using a separate Firebase test project first. The existing `js/firebase.js` still points to the configured Firebase project; changing only the website folder does not create a test database.
2. Test teacher access and student changes with test accounts and test student records.
3. Deploy the new `firestore.rules` only after the tests pass. Do not publish rules to production without testing.


### Classroom-specific batch setup

1. In Admin, enter batch names separated by commas when creating a classroom, or open **Manage classroom batches** to edit an existing classroom. The order is used by practical timetable entry and Quick Fill.
2. Assign the Class Teacher to that classroom.
3. The Class Teacher's Add Student form shows only Batch, Roll number and Name. Course, branch, year and division are taken from the teacher's assigned classroom.
4. If no batches are configured for a classroom, the Batch field shows that no batch is configured and remains optional. Configure batches in Admin before using batch-wise practical attendance.

Changing batch names after timetables or student records have been created may require updating those records to use the new names.


## Class teacher student form visibility

The Class Teacher page no longer contains Course, Branch, Year, or Division controls in the Add Student form. The classroom is taken from the teacher's assigned classroom. The only entry fields are Batch, Roll number, and Student name. The Batch list is loaded from that classroom's Admin-managed batch configuration. Adding students is disabled until the Admin configures at least one batch for the assigned classroom.


## Attendance completion, report and undo

- Class teachers: once every student in the selected roster has been marked, the student card, marking controls, count and marked-student list are hidden. The completed view shows Send report and Undo. Undo restores the last student to the marking flow and syncs the changed mark through the existing attendance sync.
- Subject teachers: after Save attendance succeeds, the marking card, marking controls, count, marked list and Save button are hidden. The completed view shows Send report and Undo. Undo deletes only the last saved entry for that teacher's own lecture, then returns the student to the marking flow.
- The Firestore rule for subject-teacher undo permits deleting only a same-day attendance entry linked to a slot owned by the signed-in teacher.
- Send report opens WhatsApp with the generated report prefilled; the teacher still reviews/sends it in WhatsApp.

Deploy the updated `firestore.rules` to Firebase before testing subject-teacher Undo.
