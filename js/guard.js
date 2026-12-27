import { auth, db, beep, doc, getDoc, setDoc, updateDoc, onSnapshot, collection, query, where, deleteField, deleteDoc, getDocs, onAuthStateChanged, signOut } from "./firebase.js";
import { teacherTimetable, familyTimetable } from "./timetable.js";
const role = document.body.dataset.role;
let everyone = [];
const leave = () => location.replace("index.html");
document.getElementById("logout").onclick = () => signOut(auth);

onAuthStateChanged(auth, async user => {
  if (!user) return leave();
  if (role === "teacher") {
    if (!(await getDoc(doc(db, "admins", user.uid))).exists()) return leave();
    document.body.hidden = false;
    await load("students");
    const all = await getDocs(collection(db, "students"));
    students.push(...all.docs.map(d => d.data()).sort((a, b) => a.roll - b.roll));
    manage();
    teacherTimetable(students);
    // Attendance is taken for one class at a time.
    everyone = [...students];
    const roomOf = s => `${s.className} ${s.division}`.trim();
    const rooms = [...new Set(everyone.map(roomOf))].sort();
    const picker = document.getElementById("attendRoom");
    picker.replaceChildren(...rooms.map(r => new Option(r)));
    if (rooms.includes(sessionStorage.getItem("room"))) picker.value = sessionStorage.getItem("room");
    sessionStorage.setItem("room", picker.value);
    picker.onchange = () => { sessionStorage.setItem("room", picker.value); location.reload(); };
    students.splice(0, students.length, ...everyone.filter(s => roomOf(s) === picker.value));
    if (students.length) {
      await load("profile");
      await load("app");
    } else document.getElementById("count").textContent = "Add students in the Students tab.";
    teacher();
  } else {
    const me = (await getDoc(doc(db, "users", user.uid))).data();
    if (!me || me.status !== "approved" || me.role !== role) return leave();
    await family(me);
    familyTimetable({ ...me.student }, user.uid);
  }
});

function teacher() {
  // Send today's marks online for students and parents.
  const push = event => {
    const d = new Date();
    const key = [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, "0")).join("-");
    const today = (JSON.parse(localStorage.getItem("history")) || {})[key];
    if (!today) return;
    students.filter(s => event || today[s.id]).forEach(s => setDoc(doc(db, "attendance", String(s.id)), { [key]: today[s.id] || deleteField() }, { merge: true }));
  };
  addEventListener("attendance-saved", push);
  push();

  if ("Notification" in window) Notification.requestPermission();
  onSnapshot(query(collection(db, "users"), where("status", "==", "pending")), snap => {
    snap.docChanges().filter(c => c.type === "added").forEach(c => {
      beep();
      try { new Notification("New approval request", { body: c.doc.data().name }); } catch (e) {}
    });
    document.getElementById("requests").replaceChildren(...snap.docs.map(d => {
      const u = d.data(), li = document.createElement("li"), b = document.createElement("button");
      const match = everyone.find(s => s.id === u.roll);
      li.textContent = `🔔 ${u.name} (${u.role}), roll ${u.roll}: ${match ? match.name : "no such student"}. @${u.username} ${u.email}`;
      b.textContent = "Approve";
      b.onclick = () => updateDoc(d.ref, { status: "approved" });
      li.append(b);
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

function manage() {
  const $ = id => document.getElementById(id);
  const el = (tag, text, cls = "") => Object.assign(document.createElement(tag), { textContent: text, className: cls });
  const room = s => `${s.className} ${s.division}`.trim();
  const rooms = [...new Set(students.map(room))];
  let chosen = rooms[0];
  const COURSES = {
    BTech: [["CSE", "Civil", "Mechanical", "Electrical"], ["FY", "SY", "TY", "Final"]],
    Diploma: [["AIML", "Civil & Environmental", "Mechatronics"], ["FY", "SY", "TY"]]
  };
  const fillCourse = () => {
    const [branches, years] = COURSES[$("course").value];
    $("branch").replaceChildren(...branches.map(x => new Option(x)));
    $("year").replaceChildren(...years.map(x => new Option(x)));
  };
  $("course").onchange = fillCourse;
  fillCourse();

  const draw = () => {
    $("chips").replaceChildren(...rooms.map(r => {
      const b = el("button", `${r} (${students.filter(s => room(s) === r).length})`, r === chosen ? "on" : "");
      b.onclick = () => { chosen = r; draw(); };
      return b;
    }));
    $("roster").replaceChildren(...students.filter(s => room(s) === chosen).map(s => {
      const card = el("article", "", "id"), del = el("button", "Remove");
      del.onclick = async () => {
        if (del.textContent === "Remove") { del.textContent = "Confirm"; return; }
        await deleteDoc(doc(db, "students", String(s.roll)));
        location.reload();
      };
      card.append(el("i", s.name[0].toUpperCase()), el("b", s.name), el("span", `Roll ${s.roll}`), el("span", room(s)), del);
      return card;
    }));
  };
  draw();

  $("add").onsubmit = async e => {
    e.preventDefault();
    const roll = Number($("newRoll").value);
    if (students.some(s => s.roll === roll)) { $("added").textContent = "That roll number already exists."; return; }
    const className = `${$("course").value} ${$("branch").value} ${$("year").value}`;
    const division = $("division").value.trim().toUpperCase();
    try {
      await setDoc(doc(db, "students", String(roll)), { roll, name: $("newName").value.trim(), className, division });
      location.reload();
    } catch (err) {
      $("added").textContent = err.message;
    }
  };
}

async function family(me) {
  await load("students");
  const own = (await getDoc(doc(db, "students", String(me.roll)))).data();
  me.student = own || { className: "", division: "" };
  students.push(own ? { ...own } : { roll: me.roll, name: me.name, className: "", division: "" });
  const record = (await getDoc(doc(db, "attendance", String(me.roll)))).data() || {};
  localStorage.setItem("history", JSON.stringify(Object.fromEntries(
    Object.entries(record).map(([day, status]) => [day, { [me.roll]: status }]))));
  const files = ["profile", "view"].concat(role === "student" ? ["edit"] : []);
  const who = document.getElementById("who");
  for (const f of files) {
    await load(f);
    // Lock the page to this account's own student.
    if (f === "view") {
      who.value = me.roll;
      who.disabled = true;
      who.dispatchEvent(new Event("change"));
    }
  }
  document.body.hidden = false;
}
