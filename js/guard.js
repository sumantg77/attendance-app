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
  const batches = [...new Set(["B1", "B2", "B3", ...classList.flatMap(c => c.batches || [])])];
  fill("batch", batches);
  $("batch").onchange = () => askCustom("batch");
  // Remember which batches a classroom has, for the Attend list.
  const noteBatch = (c, batch) => setDoc(doc(db, "classrooms", room(c)), {
    batches: [...new Set([...(classList.find(x => room(x) === room(c))?.batches || []), batch])].filter(Boolean).sort()
  }, { merge: true });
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
    $("added").textContent = `Students will be added to your assigned classroom: ${room(assigned)}.`;
  }

  // Put a classroom into the form above.
  const openAdd = () => [...document.querySelectorAll("nav button")].find(b => b.textContent === "Add").click();
  const pick = c => {
    openAdd();
    $("saveClass").hidden = true;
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

  // Move the class, its students and its timetable to the details in the form.
  const change = async (old, name) => {
    const next = {
      className: `${$("course").value} ${$("branch").value} ${$("year").value}`,
      division: $("division").value.trim().toUpperCase()
    };
    if (!$("branch").value || !$("year").value) { alert("Choose a branch and year first."); return; }
    const to = room(next);
    if (to === name) { $("added").textContent = "Change the class boxes first."; return; }
    if (rooms.includes(to)) { alert(`${to} already exists.`); return; }
    if (!next.division || !confirm(`Change "${name}" to "${to}"?`)) return;
    try {
      const batch = writeBatch(db);
      (await inRoom(old)).forEach(s => batch.update(doc(db, "students", String(s.sid || s.roll)), next));
      const table = await getDoc(doc(db, "timetables", name));
      if (table.exists()) batch.set(doc(db, "timetables", to), table.data());
      batch.delete(doc(db, "timetables", name));
      batch.set(doc(db, "classrooms", to), { ...next, batches: old.batches || [] });
      batch.delete(doc(db, "classrooms", name));
      await batch.commit();
      sessionStorage.setItem("room", to);
      location.reload();
    } catch (err) { alert(err.message); }
  };

  const remove = async (old, name) => {
    try {
      const list = await inRoom(old);
      if (!confirm(`Delete "${name}", its ${list.length} students and its timetable?`)) return;
      const batch = writeBatch(db);
      list.forEach(s => batch.delete(doc(db, "students", String(s.sid || s.roll))));
      batch.delete(doc(db, "timetables", name));
      batch.delete(doc(db, "classrooms", name));
      await batch.commit();
      location.reload();
    } catch (err) { alert(err.message); }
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
      set.append(new Option("No batch", ""), ...batches.map(b => new Option(b)));
      set.value = s.batch || "";
      set.onchange = async () => {
        await setDoc(doc(db, "students", String(s.sid || s.roll)), { batch: set.value }, { merge: true });
        await noteBatch(s, set.value);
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
    const picked = { className: `${$("course").value} ${$("branch").value} ${$("year").value}`, division: $("division").value.trim().toUpperCase() };
    if ((await inRoom(picked)).some(x => x.roll === roll)) { $("added").textContent = "That roll number is already in this class."; return; }
    const sid = `${Date.now().toString(36)}-${roll}`;
    if (!$("branch").value || !$("year").value) { $("added").textContent = "Choose a branch and year first."; return; }
    const className = `${$("course").value} ${$("branch").value} ${$("year").value}`;
    const division = $("division").value.trim().toUpperCase();
    try {
      await setDoc(doc(db, "students", sid), { sid, roll, name: $("newName").value.trim(), className, division, batch: $("batch").value });
      await noteBatch({ className, division }, $("batch").value);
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
