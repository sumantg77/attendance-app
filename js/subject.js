import { auth, db, doc, getDoc, getDocs, addDoc, collection, query, where, writeBatch, deleteDoc, onAuthStateChanged, signOut } from "./firebase.js";
const $ = id => document.getElementById(id);
const leave = () => location.replace("index.html");
$("logout").onclick = () => signOut(auth);

onAuthStateChanged(auth, async user => {
  if (!user) return leave();
  const me = (await getDoc(doc(db, "admins", user.uid))).data();
  if (me?.role !== "subject" && me?.role !== "both") return leave();
  if (me.role === "both") $("info").insertAdjacentHTML("beforebegin", '<p><a href="teacher.html">Back to class dashboard</a></p>');
  document.body.hidden = false;

  const d = new Date(), mins = d.getHours() * 60 + d.getMinutes(), day = d.getDay();
  const slots = (await getDocs(query(collection(db, "slots"), where("teacher", "==", user.uid)))).docs;
  const live = slots.find(s => s.data().day === day && mins >= s.data().from && mins <= s.data().to + 10);
  // Next lecture and the week's timings.
  const DAYS = ["", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const clock = m => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
  const line = x => `${clock(x.from)} to ${clock(x.to)}  ${x.subject}, ${x.room} ${x.batch}`;
  const all = slots.map(x => x.data());
  // Minutes from now until a lecture next starts.
  const wait = x => ((x.day - day + 7) % 7 * 1440 + x.from - mins + 10080) % 10080;
  const next = all.filter(x => wait(x) > 0).sort((a, b) => wait(a) - wait(b))[0];
  const upcoming = document.createElement("p");
  upcoming.className = "tile";
  upcoming.textContent = next ? `Upcoming: ${next.day === day ? "Today" : DAYS[next.day]}, ${line(next)}`
    : "No lectures assigned to you yet. Ask your class teacher to add you to the timetable.";
  const week = document.createElement("ul");
  all.sort((a, b) => a.day - b.day || a.from - b.from).forEach(x =>
    week.append(Object.assign(document.createElement("li"), { textContent: `${DAYS[x.day]}: ${line(x)}` })));
  $("info").after(upcoming);
  $("myweek").replaceChildren(week);
  // Open the attendance list when a lecture starts.
  if (!live) setInterval(() => {
    const t = new Date(), m = t.getHours() * 60 + t.getMinutes();
    if (all.some(x => x.day === t.getDay() && m >= x.from && m <= x.to + 10)) location.reload();
  }, 30000);
  if (!live) { $("info").textContent = "You have no lecture now. Attendance opens during your own lecture."; return; }

  // Every period of yours that is running now, so two practical batches appear together.
  const running = slots.filter(x => { const v = x.data(); return v.day === day && mins >= v.from && mins <= v.to + 10; });
  $("info").textContent = running.map(x => `${x.data().subject}: ${x.data().room} ${x.data().batch}`).join(" | ");
  const byRoll = new Map();
  for (const x of running) {
    const v = x.data();
    const found = await getDocs(query(collection(db, "students"), where("className", "==", v.className), where("division", "==", v.division)));
    found.docs.map(d => d.data()).filter(p => !v.batch || p.batch === v.batch)
      .forEach(p => byRoll.set(p.roll, { ...p, id: x.id, slot: v }));
  }
  const list = [...byRoll.values()].sort((a, b) => a.roll - b.roll);
  const marks = {}, order = [];
  const card = $("card");
  let saved = false, savedStamp = null, busySave = false, busyUndo = false;
  const attendanceRef = (p, stamp) => doc(db, "attendance", String(p.sid || p.roll), "lectures", `${p.id}_${stamp}`);
  const pending = () => list.find(p => !marks[p.roll]);
  const draw = () => {
    const p = pending();
    $("take").hidden = false;
    card.hidden = $("marks").hidden = saved || !p;
    card.style.transform = ""; card.dataset.glow = "";
    $("count").hidden = saved;
    $("count").textContent = `${order.length} of ${list.length} marked`;
    $("marked").hidden = saved;
    $("save").hidden = saved;
    $("wa").hidden = !saved;
    $("undo").disabled = order.length === 0 || busyUndo;
    if (p && !saved) {
      $("photo").hidden = !p.photo;
      if (p.photo) $("photo").src = p.photo;
      $("name").textContent = p.name;
      $("roll").textContent = `Roll no: ${p.roll} ${p.batch || ""}`;
    }
    $("pupils").replaceChildren(...list.filter(x => marks[x.roll]).map(x =>
      Object.assign(document.createElement("li"), { textContent: `${x.roll}. ${x.name}: ${marks[x.roll]}` })));
  };
  const mark = status => { if (saved) return; const p = pending(); if (!p) return; marks[p.roll] = status; order.push(p.roll); draw(); };
  document.querySelectorAll("[data-s]").forEach(b => b.onclick = () => mark(b.dataset.s));
  $("undo").onclick = async () => {
    if (busyUndo || !order.length) return;
    const roll = order[order.length - 1];
    const pupil = list.find(p => String(p.roll) === String(roll));
    busyUndo = true;
    $("undo").disabled = true;
    if (saved && pupil) {
      try {
        await deleteDoc(attendanceRef(pupil, savedStamp));
        saved = false;
        savedStamp = null;
        $("said").textContent = "Last saved mark undone. Mark the student again and save attendance.";
        $("wa").hidden = true;
      } catch (e) {
        busyUndo = false;
        $("said").textContent = "Undo failed. The saved attendance was not changed.";
        draw();
        return;
      }
    }
    delete marks[roll];
    order.pop();
    busyUndo = false;
    draw();
  };
  let start = null;
  const way = (x, y) => y < -80 && -y > Math.abs(x) ? "On leave" : x > 80 ? "Present" : x < -80 ? "Absent" : "";
  card.onpointerdown = e => { start = [e.clientX, e.clientY]; card.setPointerCapture(e.pointerId); };
  card.onpointermove = e => {
    if (!start) return;
    const x = e.clientX - start[0], y = e.clientY - start[1];
    card.style.transform = `translate(${x}px, ${y}px) rotate(${x / 18}deg)`;
    card.dataset.glow = way(x, y);
  };
  card.onpointerup = e => {
    if (!start) return;
    const status = way(e.clientX - start[0], e.clientY - start[1]);
    start = null;
    status ? mark(status) : draw();
  };
  card.onpointercancel = () => { start = null; draw(); };
  draw();
  $("save").hidden = false;
  $("save").onclick = async () => {
    if (busySave || saved || order.length === 0) return;
    busySave = true;
    $("save").disabled = true;
    const now = new Date(), date = { y: now.getFullYear(), m: now.getMonth() + 1, d: now.getDate() };
    const stamp = date.y * 10000 + date.m * 100 + date.d;
    const batch = writeBatch(db);
    list.filter(p => marks[p.roll]).forEach(p => batch.set(attendanceRef(p, stamp),
      { ...date, status: marks[p.roll], slot: p.id, subject: p.slot.subject, time: p.slot.start }));
    const slow = setTimeout(() => $("said").textContent = "Waiting for internet. Keep the app open until it says Saved.", 4000);
    try {
      await batch.commit();
      clearTimeout(slow);
      saved = true;
      savedStamp = stamp;
      const names = st => list.filter(p => marks[p.roll] === st).map(p => `${p.roll}. ${p.name}`).join("\n") || "None";
      const report = `Attendance, ${$("info").textContent}, ${now.toLocaleDateString("en-IN")}\nPresent: ${list.filter(p => marks[p.roll] === "Present").length} of ${list.length}\nAbsent: ${list.filter(p => marks[p.roll] === "Absent").length}\nOn leave: ${list.filter(p => marks[p.roll] === "On leave").length}\n\nAbsent:\n${names("Absent")}\n\nOn leave:\n${names("On leave")}`;
      $("wa").href = "https://wa.me/?text=" + encodeURIComponent(report);
      $("wa").textContent = "Send report";
      $("said").textContent = `Saved ${order.length} of ${list.length} students.`;
      draw();
    } catch (e) {
      clearTimeout(slow);
      $("said").textContent = "Not saved. Your lecture time may be over.";
    } finally {
      busySave = false;
      $("save").disabled = false;
      draw();
    }
  };
});
