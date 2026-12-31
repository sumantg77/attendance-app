import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { auth, db, beep, doc, getDoc, getDocs, setDoc, getAuth, createUserWithEmailAndPassword, updateDoc, deleteDoc, onSnapshot, collection, query, where, writeBatch, onAuthStateChanged, signOut } from "./firebase.js";
const $ = id => document.getElementById(id);
const leave = () => location.replace("index.html");
$("logout").onclick = () => signOut(auth);
const fail = e => $("said").textContent = e.message;

function item(text, actions) {
  const li = document.createElement("li");
  li.textContent = text;
  actions.forEach(([label, run]) => {
    const b = document.createElement("button");
    b.textContent = label;
    b.onclick = () => {
      if (label === "Remove access" && b.textContent === label) { b.textContent = "Tap again to remove"; return; }
      run().catch(fail);
    };
    li.append(b);
  });
  return li;
}

onAuthStateChanged(auth, async user => {
  if (!user) return leave();
  if ((await getDoc(doc(db, "admins", user.uid))).data()?.role !== "admin") return leave();
  document.body.hidden = false;

  onSnapshot(query(collection(db, "users"), where("status", "==", "pending")), snap => {
    if (snap.docChanges().some(c => c.type === "added")) beep();
    $("pending").replaceChildren(...snap.docs.map(d => {
      const u = d.data();
      const approveAs = role => async () => {
        const batch = writeBatch(db);
        batch.set(doc(db, "admins", d.id), { role, name: u.name, username: u.username });
        batch.update(d.ref, { status: "approved" });
        await batch.commit();
      };
      const actions = u.role === "teacher"
        ? [["Approve as class teacher", approveAs("teacher")], ["Approve as subject teacher", approveAs("subject")], ["Approve as both", approveAs("both")]]
        : [];
      const li = item(`${u.name} (${u.role}) @${u.username} ${u.roll || ""}`, [...actions, ["Reject", () => deleteDoc(d.ref)]]);
      if (u.role !== "teacher") getDocs(query(collection(db, "students"), where("roll", "==", u.roll))).then(r => r.docs.forEach(x => {
        const m = x.data(), b = document.createElement("button");
        if (u.className && (m.className !== u.className || m.division !== u.division)) return;
        b.textContent = `Approve as ${m.name}, ${m.className} ${m.division}`;
        b.onclick = () => updateDoc(d.ref, { status: "approved", sid: x.id }).catch(fail);
        li.append(b);
      }));
      return li;
    }));
  }, fail);

  const classes = await getDocs(collection(db, "classrooms"));
  const classroomData = new Map(classes.docs.map(c => [c.id, c.data()]));
  $("tClass").replaceChildren(new Option("None", ""), ...classes.docs.map(c => new Option(c.id)));
  $("batchRoom").replaceChildren(new Option("Choose classroom…", ""), ...classes.docs.map(c => new Option(c.id)));
  const cleanBatches = value => {
    const result = [], seen = new Set();
    value.split(/[,;\n]/).map(x => x.trim()).filter(Boolean).forEach(x => {
      const key = x.toLocaleLowerCase();
      if (!seen.has(key)) { seen.add(key); result.push(x); }
    });
    return result;
  };
  const showRoomBatches = () => {
    const id = $("batchRoom").value;
    $("roomBatches").value = (classroomData.get(id)?.batches || []).join(", ");
    $("batchNote").textContent = "";
  };
  $("batchRoom").onchange = showRoomBatches;
  $("batchForm").onsubmit = async e => {
    e.preventDefault();
    const id = $("batchRoom").value;
    if (!id || !classroomData.has(id)) return $("batchNote").textContent = "Choose a classroom first.";
    const batches = cleanBatches($("roomBatches").value);
    if (batches.some(b => b.length > 30)) return $("batchNote").textContent = "Each batch name must be 30 characters or fewer.";
    try {
      await updateDoc(doc(db, "classrooms", id), { batches });
      classroomData.set(id, { ...classroomData.get(id), batches });
      $("batchNote").textContent = batches.length ? `Saved ${batches.length} batches for ${id}.` : `Batch list cleared for ${id}.`;
    } catch (err) { $("batchNote").textContent = err.message; }
  };

  $("room").onsubmit = async e => {
    e.preventDefault();
    const clean = id => $(id).value.trim().replace(/\//g, "-").replace(/\s+/g, "-");
    const className = `${clean("cCourse")} ${$("cBranch").value.trim().replace(/\//g, "-")} ${clean("cYear")}`, division = clean("cDivision").toUpperCase();
    const id = `${className} ${division}`;
    try {
      if ((await getDoc(doc(db, "classrooms", id))).exists()) return fail({ message: `${id} already exists.` });
      const batches = cleanBatches($("cBatches").value);
      if (batches.some(b => b.length > 30)) return fail({ message: "Each batch name must be 30 characters or fewer." });
      await setDoc(doc(db, "classrooms", id), { className, division, batches });
      classroomData.set(id, { className, division, batches });
      $("tClass").add(new Option(id));
      $("batchRoom").add(new Option(id));
      $("batchRoom").value = id;
      showRoomBatches();
      $("said").textContent = `${id} created. Now assign its class teacher.`;
      $("room").reset();
    } catch (err) { fail(err); }
  };

  // A second Firebase instance creates accounts without logging the admin out.
  const maker = getAuth(initializeApp(auth.app.options, "maker"));
  let editing = null;
  $("teacher").onreset = () => {
    editing = null;
    $("login").hidden = false;
    $("title").textContent = "New teacher";
    $("tSave").textContent = "Create account";
  };
  $("teacher").onsubmit = async e => {
    e.preventDefault();
    const selectedRoomId = $("tClass").value;
    const selectedClassData = classroomData.get(selectedRoomId) || {};
    // Fall back to the classroom document ID for classrooms created moments ago on this page.
    const lastSpace = selectedRoomId.lastIndexOf(" ");
    const data = { name: $("tName").value.trim(), subject: $("tSubject").value.trim(), role: $("tRole").value,
      classRoom: $("tRole").value === "subject" ? "" : selectedRoomId,
      className: $("tRole").value === "subject" ? "" : (selectedClassData.className || (lastSpace > 0 ? selectedRoomId.slice(0, lastSpace) : "")),
      division: $("tRole").value === "subject" ? "" : (selectedClassData.division || (lastSpace > 0 ? selectedRoomId.slice(lastSpace + 1) : "")) };
    if (data.role !== "subject" && (!data.classRoom || !data.className || !data.division))
      return fail({ message: "Choose a valid classroom for this class teacher." });
    $("tSave").disabled = true;
    try {
      if (editing) await setDoc(doc(db, "admins", editing), data, { merge: true });
      else {
        const username = $("tUser").value.trim().toLowerCase();
        if (!/^[a-z0-9_]{3,20}$/.test(username)) throw new Error("Username: 3 to 20 letters, numbers or underscores.");
        const { user: made } = await createUserWithEmailAndPassword(maker, `${username}@attendance.example.com`, $("tPass").value);
        const batch = writeBatch(db);
        batch.set(doc(db, "admins", made.uid), { ...data, username });
        batch.set(doc(db, "users", made.uid), { name: data.name, username, role: "teacher", status: "approved", roll: 0, email: "" });
        await batch.commit();
        await signOut(maker);
      }
      $("said").textContent = `${data.name} saved.`;
      $("teacher").reset();
    } catch (err) { fail(err); }
    $("tSave").disabled = false;
  };

  const kinds = { teacher: "Class teacher", subject: "Subject teacher", both: "Class and subject teacher", admin: "Admin" };
  onSnapshot(collection(db, "admins"), snap => $("staff").replaceChildren(...snap.docs.filter(d => d.id !== user.uid).map(d => {
    const t = d.data();
    return item(`${t.name || d.id} @${t.username || ""}: ${kinds[t.role]} ${t.subject || ""} ${t.classRoom || ""}`, [
      ["Edit", async () => {
        editing = d.id;
        $("login").hidden = true;
        $("title").textContent = `Edit ${t.name || "teacher"}`;
        $("tSave").textContent = "Save changes";
        $("tName").value = t.name || "";
        $("tSubject").value = t.subject || "";
        $("tRole").value = t.role;
        $("tClass").value = t.classRoom || "";
        $("title").scrollIntoView();
      }],
      ["Remove access", async () => {
        const batch = writeBatch(db);
        batch.delete(d.ref);
        batch.delete(doc(db, "users", d.id));
        await batch.commit();
      }]]);
  })), fail);

  onSnapshot(query(collection(db, "users"), where("role", "in", ["student", "parent"])), snap => {
    const show = () => {
      const text = $("search").value.trim().toLowerCase();
      const list = snap.docs.filter(d => `${d.data().name} ${d.data().username} ${d.data().roll}`.toLowerCase().includes(text));
      $("people").replaceChildren(...list.slice(0, 50).map(d => {
        const u = d.data();
        return item(`${u.name} (${u.role}) @${u.username}, roll ${u.roll}: ${u.status}`, [
          ["Edit", async () => {
            const name = prompt("Name", u.name);
            if (name === null) return;
            const roll = Number(prompt("Roll number", u.roll));
            if (name.trim() && roll > 0) await updateDoc(d.ref, { name: name.trim(), roll });
          }],
          [u.status === "approved" ? "Block" : "Approve", () => updateDoc(d.ref, { status: u.status === "approved" ? "blocked" : "approved" })],
          ["Remove access", () => deleteDoc(d.ref)]]);
      }));
    };
    $("search").oninput = show;
    show();
  }, fail);
});
