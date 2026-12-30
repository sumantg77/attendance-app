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
    const batch = writeBatch(db);
    changed.forEach(s => batch.set(doc(db, "attendance", String(s.id)), { [key]: today[s.id] || deleteField() }, { merge: true }));
    await batch.commit();
    changed.forEach(s => sent[s.id] = today[s.id] || "");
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
    document.getElementById("requests").replaceChildren(...snap.docs.filter(d => d.data().role !== "teacher").map(d => {
      const u = d.data(), li = document.createElement("li"), b = document.createElement("button");
      li.textContent = `🔔 ${u.name} (${u.role}), roll ${u.roll}. @${u.username} ${u.email}`;
      getDocs(query(collection(db, "students"), where("roll", "==", u.roll))).then(r => {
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
  const COURSES = {
    BTech: [["CSE", "Civil", "Mechanical", "Electrical", "Mechatronics"], ["FY", "SY", "TY", "Final"]],
    Diploma: [["AIML", "Civil & Environmental", "Mechatronics"], ["FY", "SY", "TY"]]
  };
  // Lists show the standard choices, ones already used, and "+ Custom".
  const used = classList.map(c => {
    const w = c.className.split(" ");
    return { course: w[0], branch: w.slice(1, -1).join(" "), year: w[w.length - 1] };
  });
  const custom = () => new Option("+ Custom…", "custom");
  const fill = (id, values) => {
    const list = [...new Set(values)].filter(Boolean).map(x => new Option(x));
    $(id).replaceChildren(...(list.length ? list : [new Option("Choose…", "")]), custom());
  };
  const askCustom = (id, oneWord) => {
    const select = $(id);
    if (select.value !== "custom") return;
    let text = (prompt(`Type the new ${id} name`) || "").trim().replace(/\//g, "-");
    if (oneWord) text = text.replace(/\s+/g, "-"); // course and year must be one word
    if (text) select.add(new Option(text), select.options.length - 1);
    select.value = text || select.options[0].value;
  };
  const fillCourse = () => {
    const course = $("course").value;
    const [branches, years] = COURSES[course] || [[], ["FY", "SY", "TY", "Final"]];
    const mine = used.filter(u => u.course === course);
    fill("branch", [...branches, ...mine.map(u => u.branch)]);
    fill("year", [...years, ...mine.map(u => u.year)]);
  };
  used.forEach(u => {
    if (![...$("course").options].some(o => o.value === u.course)) $("course").add(new Option(u.course));
  });
  $("course").add(custom());
  $("course").onchange = () => { askCustom("course", true); fillCourse(); };
  $("branch").onchange = () => askCustom("branch");
  $("year").onchange = () => askCustom("year", true);
  // Batches belong to the assigned classroom only; there are no shared B1/B2/B3 defaults.
  const batches = [...new Set(classList.flatMap(c => Array.isArray(c.batches) ? c.batches : []))].sort((a, b) => a.localeCompare(b));
  const batchPicker = $("batch");
  batchPicker.replaceChildren(
    new Option(batches.length ? "Choose batch…" : "No batch configured", ""),
    ...batches.map(b => new Option(b, b))
  );
  batchPicker.required = batches.length > 0;
  fillCourse();

  // The class teacher's assigned classroom is preselected and locked.
  const assigned = classList.find(c => room(c) === staff.classRoom);
  if (assigned) {
    const [assignedCourse, ...assignedRest] = assigned.className.split(" ");
    const assignedYear = assignedRest.pop();
    const assignedBranch = assignedRest.join(" ");
    if (![...$("course").options].some(o => o.value === assignedCourse)) $("course").add(new Option(assignedCourse, assignedCourse));
    $("course").value = assignedCourse;
    fillCourse();
    if (![...$("branch").options].some(o => o.value === assignedBranch)) $("branch").add(new Option(assignedBranch, assignedBranch));
    if (![...$("year").options].some(o => o.value === assignedYear)) $("year").add(new Option(assignedYear, assignedYear));
    $("branch").value = assignedBranch;
    $("year").value = assignedYear;
    $("division").value = assigned.division;
    ["course", "branch", "year", "division"].forEach(id => { $(id).disabled = true; });
    $("classFields").hidden = true;
    $("added").textContent = batches.length
      ? `Students will be added to ${room(assigned)}. Choose the batch, then enter the student's roll number and name.`
      : `Students will be added to ${room(assigned)}. No batches are configured yet; ask the Admin to set them if students need batch assignments.`;
  }

  // Put a classroom into the form above.
  const openAdd = () => [...document.querySelectorAll("nav button")].find(b => b.textContent === "Add").click();
  const pick = c => {
    openAdd();
    const [course, ...rest] = c.className.split(" ");
    const year = rest.pop();
    $("course").value = course;
    $("course").onchange();
    $("branch").value = rest.join(" ");
    $("year").value = year;
    $("division").value = c.division;
    $("newRoll").focus();
    $("added").textContent = `Adding to ${room(c)}.`;
  };

  const draw = async () => {
    $("chips").replaceChildren(...rooms.map(r => {
      const b = el("button", r, r === chosen ? "on" : "");
      b.onclick = () => { chosen = r; draw(); };
      return b;
    }));
    if (!chosen) return;
    const old = classList.find(c => room(c) === chosen);
    const tools = el("div", "", "row");
    const addHere = el("button", "Add student here");
    addHere.onclick = () => pick(old);
    // Classroom creation, renaming and deletion belong to Admin only.
    tools.append(addHere);
    $("chips").append(tools);
    const list = await inRoom(classList.find(c => room(c) === chosen));
    $("roster").replaceChildren(...list.map(s => {
      const card = el("article", "", "id"), del = el("button", "Remove");
      del.onclick = async () => {
        if (del.textContent === "Remove") { del.textContent = "Confirm"; return; }
        await deleteDoc(doc(db, "students", String(s.sid || s.roll)));
        location.reload();
      };
      const set = el("select", "");
      set.setAttribute("aria-label", `Batch of ${s.name}`);
      const choices = [...batches];
      if (s.batch && !choices.includes(s.batch)) choices.unshift(s.batch); // preserve legacy labels until Admin updates them
      set.append(new Option("No batch", ""), ...choices.map(b => new Option(b)));
      set.value = s.batch || "";
      set.onchange = async () => {
        await setDoc(doc(db, "students", String(s.sid || s.roll)), { batch: set.value }, { merge: true });
        location.reload();
      };
      const face = el("i", s.photo ? "" : s.name[0].toUpperCase());
      if (s.photo) face.style.background = `url("${encodeURI(s.photo)}") center / cover`;
      card.append(face, el("b", s.name), el("span", `Roll ${s.roll}`), set, del);
      return card;
    }));
  };
  draw();

  $("add").onsubmit = async e => {
    e.preventDefault();
    const roll = Number($("newRoll").value);
    const assigned = classList.find(c => room(c) === staff.classRoom);
    if (!assigned) { $("added").textContent = "Your assigned classroom could not be found. Ask the Admin."; return; }
    const picked = { className: assigned.className, division: assigned.division };
    if ((await inRoom(picked)).some(x => Number(x.roll) === roll)) { $("added").textContent = "That roll number is already in this classroom."; return; }
    const sid = `${Date.now().toString(36)}-${roll}`;
    const className = assigned.className;
    const division = assigned.division;
    const selectedBatch = $("batch").value;
    if (batches.length && !batches.includes(selectedBatch)) { $("added").textContent = "Choose one of the batches configured for your classroom."; return; }
    try {
      await setDoc(doc(db, "students", sid), { sid, roll, name: $("newName").value.trim(), className, division, batch: selectedBatch });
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
