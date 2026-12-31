import { auth, db, beep, doc, getDoc, setDoc, updateDoc, onSnapshot, collection, query, where, deleteField, deleteDoc, getDocs, writeBatch, onAuthStateChanged, signOut } from "./firebase.js";
import { monthlyReport } from "./report.js";
import { quickFill } from "./quickfill.js";
import { teacherTimetable, familyTimetable } from "./timetable.js";
const role = document.body.dataset.role;
const roomOf = s => `${s.className} ${s.division}`.trim();
const inRoom = c => getDocs(query(collection(db, "students"), where("className", "==", c.className), where("division", "==", c.division)))
  .then(r => r.docs.map(d => d.data()).sort((a, b) => Number(a.roll) - Number(b.roll)));
let classList = [];
const leave = () => location.replace("index.html");
document.getElementById("logout").onclick = () => signOut(auth);

onAuthStateChanged(auth, async user => {
  if (!user) return leave();
  if (role === "teacher") {
    const staff = (await getDoc(doc(db, "admins", user.uid))).data();
    if (!staff) return leave();
    if (staff.role === "admin") return location.replace("admin.html");
    if (staff.role === "subject") return location.replace("subject.html");
    document.body.hidden = false;
    await load("students");
    // Class teachers (including the "both" role) load only their assigned classroom.
    // Firestore rules enforce the same boundary; this is not just a UI filter.
    if (!staff.classRoom) {
      document.body.hidden = false;
      document.getElementById("count").textContent = "No classroom is assigned to your account. Ask the Admin to assign one.";
      return;
    }
    const assignedClassroom = await getDoc(doc(db, "classrooms", staff.classRoom));
    if (!assignedClassroom.exists()) {
      document.body.hidden = false;
      document.getElementById("count").textContent = "Your assigned classroom was not found. Ask the Admin to check your classroom assignment.";
      return;
    }
    classList = [assignedClassroom.data()];
    if (staff.role === "both") document.querySelector("header").insertAdjacentHTML("afterend", '<p><a href="subject.html">Take my lecture attendance</a></p>');
    classList.sort((a, b) => roomOf(a).localeCompare(roomOf(b)));
    const picker = document.getElementById("attendRoom");
    picker.replaceChildren(...classList.flatMap(c => [roomOf(c), ...(c.batches || []).map(b => `${roomOf(c)} · ${b}`)]).map(x => new Option(x)));
    const saved = sessionStorage.getItem("room");
    if ([...picker.options].some(o => o.value === saved)) picker.value = saved;
    const mine = (await getDocs(query(collection(db, "slots"), where("teacher", "==", user.uid)))).docs.map(d => d.data());
    const running = () => {
      const d = new Date(), m = d.getHours() * 60 + d.getMinutes();
      const live = mine.filter(s => s.day === d.getDay() && m >= s.from && m <= s.to && classList.some(c => roomOf(c) === s.room));
      if (!live.length) return "";
      const one = live.length === 1 && live[0].batch ? `${live[0].room} · ${live[0].batch}` : live[0].room;
      return [...picker.options].some(o => o.value === one) ? one : live[0].room;
    };
    if (running()) picker.value = running();
    picker.parentElement.hidden = !!running();
    setInterval(() => { if (running() && running() !== picker.value) location.reload(); }, 30000);
    sessionStorage.setItem("room", picker.value);
    picker.onchange = () => { sessionStorage.setItem("room", picker.value); location.reload(); };
    const [activeRoom, activeBatch] = picker.value.split(" · ");
    const active = classList.find(c => roomOf(c) === activeRoom);
    if (active) students.push(...(await inRoom(active)).filter(s => !activeBatch || s.batch === activeBatch));
    manage(staff);
    teacherTimetable(classList);
    quickFill(classList);
    monthlyReport(classList);
    if (students.length) {
      await load("profile");
      students.sort((a, b) => Number(a.roll) - Number(b.roll)); // local edits must not change the order
      await load("app");
    } else document.getElementById("count").textContent = "Add students in the Students tab.";
    await lockAttend(user.uid, picker.value);
    teacher();
  } else {
    const me = (await getDoc(doc(db, "users", user.uid))).data();
    if (!me || me.status !== "approved" || me.role !== role) return leave();
    await family(me);
    familyTimetable({ ...me.student }, user.uid);
  }
});

// The swipe card opens only during this teacher's own lecture for the chosen class.
async function lockAttend(uid, chosen) {
  const [room, batch] = chosen.split(" · ");
  const slots = (await getDocs(query(collection(db, "slots"), where("teacher", "==", uid)))).docs.map(d => d.data());
  const count = document.getElementById("count");
  const section = count.parentElement;
  const note = document.createElement("p");
  note.className = "tile";
  count.before(note);
  const check = () => {
    const d = new Date(), mins = d.getHours() * 60 + d.getMinutes();
    const now = slots.filter(s => s.room === room && s.day === d.getDay() && mins >= s.from && mins <= s.to + 10);
    // The whole division opens when her running practicals cover every student's batch.
    const live = now.find(s => !s.batch || s.batch === batch)
      || (!batch && students.length && students.every(p => now.some(s => s.batch === p.batch)) ? now[0] : null);
    section.classList.toggle("locked", !live);
    note.textContent = live ? `Your lecture: ${live.subject}`
      : "Attendance is closed. It opens during your own lecture for this class. For a practical, choose your batch above.";
  };
  check();
  setInterval(check, 20000);
}

function teacher() {
  // Send only the marks that changed, together, a few seconds after the last swipe.
  let timer;
  const push = async () => {
    const d = new Date();
    const key = [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, "0")).join("-");
    const today = (JSON.parse(localStorage.getItem("history")) || {})[key] || {};
    const sent = JSON.parse(localStorage.getItem("sent:" + key)) || {};
    const changed = students.filter(s => (today[s.id] || "") !== (sent[s.id] || ""));
    if (!changed.length) return;
    await Promise.all(changed.map(s => setDoc(doc(db, "attendance", String(s.id)), { [key]: today[s.id] || deleteField() }, { merge: true })
      .then(() => sent[s.id] = today[s.id] || "")
      .catch(e => console.error("Attendance not saved for", s.id, e))));
    localStorage.setItem("sent:" + key, JSON.stringify(sent));
  };
  const later = () => { clearTimeout(timer); timer = setTimeout(push, 300); };
  addEventListener("attendance-saved", later);
  push();

  if ("Notification" in window) Notification.requestPermission();
  onSnapshot(query(collection(db, "users"), where("status", "==", "pending")), snap => {
    snap.docChanges().filter(c => c.type === "added").forEach(c => {
      beep();
      try { new Notification("New approval request", { body: c.doc.data().name }); } catch (e) {}
    });
    document.getElementById("requests").replaceChildren(...snap.docs.filter(d => {
      const u = d.data(); // only requests for this teacher's class (older ones have no class)
      return u.role !== "teacher" && (!u.className || classList.some(c => c.className === u.className && c.division === u.division));
    }).map(d => {
      const u = d.data(), li = document.createElement("li"), b = document.createElement("button");
      li.textContent = `🔔 ${u.name} (${u.role}), roll ${u.roll}. @${u.username} ${u.email}`;
      Promise.all(classList.map(c => getDocs(query(collection(db, "students"), where("roll", "==", u.roll),
        where("className", "==", c.className), where("division", "==", c.division))))).then(found => {
        const r = { docs: found.flatMap(f => f.docs) };
        const matches = r.docs.map(x => ({ sid: x.id, ...x.data() })).filter(m => classList.some(c => roomOf(c) === roomOf(m)));
        if (!matches.length) li.append(" No student with this roll number in your class.");
        matches.forEach(m => {
          const b = document.createElement("button");
          b.textContent = `Approve as ${m.name}, ${roomOf(m)}`;
          b.onclick = () => updateDoc(d.ref, { status: "approved", sid: m.sid });
          li.append(b);
        });
      });
      return li;
    }));
  });
}

function load(name) {
  return new Promise(done => {
    const s = document.createElement("script");
    s.src = `js/${name}.js`;
    s.onload = done;
    document.body.append(s);
  });
}

function manage(staff) {
  const $ = id => document.getElementById(id);
  const el = (tag, text, cls = "") => Object.assign(document.createElement(tag), { textContent: text, className: cls });
  const room = s => `${s.className} ${s.division}`.trim();
  const rooms = classList.map(room);
  let chosen = rooms[0];
  const assigned = classList.find(c => room(c) === staff.classRoom);
  const batchPicker = $("batch");
  const addButton = $("add").querySelector('button[type="submit"], button:not([type])');

  // Class Teacher student form: classroom is fixed by the account, so only
  // the batch, roll number and student name are shown/collected.
  const batches = assigned && Array.isArray(assigned.batches)
    ? [...new Set(assigned.batches.map(b => String(b).trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b))
    : [];
  batchPicker.replaceChildren(
    new Option(batches.length ? "Choose batch…" : "No batches configured", ""),
    ...batches.map(b => new Option(b, b))
  );
  batchPicker.required = true;
  batchPicker.disabled = !batches.length;
  if (!assigned) {
    $("added").textContent = "Your assigned classroom could not be found. Ask the Admin to check your account.";
    addButton.disabled = true;
  } else if (!batches.length) {
    $("added").textContent = `Your classroom is ${room(assigned)}, but the Admin has not configured its batches yet.`;
    addButton.disabled = true;
  } else {
    $("added").textContent = `Adding students to ${room(assigned)}. Choose a batch, then enter the roll number and name.`;
    addButton.disabled = false;
  }

  const openAdd = () => [...document.querySelectorAll("nav button")].find(b => b.textContent === "Add")?.click();
  const pick = c => {
    openAdd();
    batchPicker.value = "";
    $("newRoll").focus();
    $("added").textContent = `Adding to ${room(c)}. Choose the student's batch.`;
  };

  const draw = async () => {
    $("chips").replaceChildren(...rooms.map(r => {
      const b = el("button", r, r === chosen ? "on" : "");
      b.onclick = () => { chosen = r; draw(); };
      return b;
    }));
    if (!chosen) return;
    const current = classList.find(c => room(c) === chosen);
    if (!current) return;
    const tools = el("div", "", "row");
    const addHere = el("button", "Add student here");
    addHere.onclick = () => pick(current);
    tools.append(addHere);
    $("chips").append(tools);
    const list = await inRoom(current);
    $("roster").replaceChildren(...list.map(s => {
      const card = el("article", "", "id"), del = el("button", "Remove");
      del.onclick = async () => {
        if (del.textContent === "Remove") { del.textContent = "Confirm"; return; }
        await deleteDoc(doc(db, "students", String(s.sid || s.roll)));
        location.reload();
      };
      const set = el("select", "");
      set.setAttribute("aria-label", `Batch of ${s.name}`);
      set.append(new Option("Choose batch…", ""), ...batches.map(b => new Option(b, b)));
      set.value = batches.includes(s.batch) ? s.batch : "";
      set.onchange = async () => {
        if (!batches.includes(set.value)) return;
        await setDoc(doc(db, "students", String(s.sid || s.roll)), { batch: set.value }, { merge: true });
        location.reload();
      };
      const face = el("i", s.photo ? "" : (s.name || "?")[0].toUpperCase());
      if (s.photo) face.style.background = `url("${encodeURI(s.photo)}") center / cover`;
      card.append(face, el("b", s.name), el("span", `Roll ${s.roll}`), set, del);
      return card;
    }));
  };
  draw();

  $("add").onsubmit = async e => {
    e.preventDefault();
    if (!assigned) { $("added").textContent = "Your assigned classroom could not be found. Ask the Admin."; return; }
    if (!batches.length) { $("added").textContent = "No batches are configured for your classroom. Ask the Admin to add batches first."; return; }
    const roll = Number($("newRoll").value);
    const name = $("newName").value.trim();
    const selectedBatch = batchPicker.value;
    if (!Number.isInteger(roll) || roll < 1) { $("added").textContent = "Enter a valid roll number."; return; }
    if (!name) { $("added").textContent = "Enter the student's name."; return; }
    if (!batches.includes(selectedBatch)) { $("added").textContent = "Choose a batch configured for your classroom."; return; }
    if ((await inRoom(assigned)).some(x => Number(x.roll) === roll)) {
      $("added").textContent = "That roll number is already in this classroom.";
      return;
    }
    const sid = `${Date.now().toString(36)}-${roll}`;
    try {
      await setDoc(doc(db, "students", sid), {
        sid,
        roll,
        name,
        className: assigned.className,
        division: assigned.division,
        batch: selectedBatch
      });
      location.reload();
    } catch (err) {
      $("added").textContent = err.message;
    }
  };
}
async function family(me) {
  me.sid = me.sid || String(me.roll);
  await load("students");
  const own = (await getDoc(doc(db, "students", me.sid))).data();
  me.student = own || { className: "", division: "" };
  students.push(own ? { ...own } : { roll: me.roll, name: me.name, className: "", division: "" });
  const record = (await getDoc(doc(db, "attendance", me.sid))).data() || {};
  localStorage.setItem("history", JSON.stringify(Object.fromEntries(
    Object.entries(record).map(([day, status]) => [day, { [me.sid]: status }]))));
  // Send the student's photo online so the teacher's card can show it.
  addEventListener("profile-saved", async e => {
    const { photo } = e.detail;
    if (!photo?.startsWith("data:")) return;
    const note = document.getElementById("note");
    try {
      await updateDoc(doc(db, "students", me.sid), { photo });
      note.textContent = "Profile saved. Your teacher can now see your photo.";
    } catch (err) {
      note.textContent = "Saved on this device, but the photo could not be uploaded. Ask your teacher to check your roll number.";
    }
  });
  const lectures = await getDocs(collection(db, "attendance", me.sid, "lectures"));
  const history = JSON.parse(localStorage.getItem("history"));
  lectures.docs.forEach(x => {
    const v = x.data(), day = [v.y, v.m, v.d].map(n => String(n).padStart(2, "0")).join("-");
    history[`${day} ${v.time} ${v.subject}`] = { [me.sid]: v.status };
  });
  localStorage.setItem("history", JSON.stringify(history));
  const files = ["profile", "view"].concat(role === "student" ? ["edit"] : []);
  const who = document.getElementById("who");
  for (const f of files) {
    await load(f);
    // Lock the page to this account's own student.
    if (f === "view") {
      who.value = me.sid;
      who.disabled = true;
      who.dispatchEvent(new Event("change"));
    }
  }
  document.body.hidden = false;
}
