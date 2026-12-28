import { auth, db, doc, getDoc, getDocs, addDoc, collection, query, where, writeBatch, onAuthStateChanged, signOut } from "./firebase.js";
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
  $("save").parentElement.after(Object.assign(document.createElement("h2"), { textContent: "My timetable" }), week);
  // Open the attendance list when a lecture starts.
  if (!live) setInterval(() => {
    const t = new Date(), m = t.getHours() * 60 + t.getMinutes();
    if (all.some(x => x.day === t.getDay() && m >= x.from && m <= x.to + 10)) location.reload();
  }, 30000);
  if (!live) { $("info").textContent = "You have no lecture now. Attendance opens during your own lecture."; return; }
  const slot = live.data();
  $("info").textContent = `${slot.subject}: ${slot.room} ${slot.batch}`;
  const found = await getDocs(query(collection(db, "students"), where("className", "==", slot.className), where("division", "==", slot.division)));
  const list = found.docs.map(x => x.data()).filter(s => !slot.batch || s.batch === slot.batch).sort((a, b) => a.roll - b.roll);
  const marks = {};
  $("pupils").replaceChildren(...list.map(s => {
    const li = document.createElement("li"), row = document.createElement("div");
    li.textContent = `${s.roll}. ${s.name}`;
    row.className = "row";
    ["Present", "Absent", "On leave"].forEach(status => {
      const b = document.createElement("button");
      b.textContent = status;
      b.onclick = () => { marks[s.roll] = status; [...row.children].forEach(x => x.classList.toggle("on", x === b)); };
      row.append(b);
    });
    li.append(row);
    return li;
  }));
  $("save").hidden = false;
  $("save").onclick = async () => {
    const now = new Date(), date = { y: now.getFullYear(), m: now.getMonth() + 1, d: now.getDate() };
    const id = `${live.id}_${date.y * 10000 + date.m * 100 + date.d}`;
    const batch = writeBatch(db);
    Object.entries(marks).forEach(([roll, status]) => batch.set(doc(db, "attendance", roll, "lectures", id),
      { ...date, status, slot: live.id, subject: slot.subject, time: slot.start }));
    try {
      await batch.commit();
      $("said").textContent = `Saved ${Object.keys(marks).length} of ${list.length} students.`;
    } catch (e) { $("said").textContent = "Not saved. Your lecture time may be over."; }
  };
});
