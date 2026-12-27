import { db, beep, doc, setDoc, onSnapshot } from "./firebase.js";
const $ = id => document.getElementById(id);
const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const room = s => `${s.className} ${s.division}`.trim();

// "Current lecture" card at the top of the Home tab, refreshed every 20 seconds.
let latest = [], label = "";
const now = Object.assign(document.createElement("p"), { className: "tile" });
document.querySelector("[data-tab]").prepend(now);

function current() {
  const d = new Date();
  const day = ["Sunday", ...DAYS][d.getDay()];
  const time = d.toTimeString().slice(0, 5);
  const today = latest.filter(e => e.day === day).sort((a, b) => a.time.localeCompare(b.time));
  const live = today.find(e => e.end && e.time <= time && time < e.end);
  const next = today.find(e => e.time > time);
  now.textContent = label + (live ? `Now: ${live.subject}, ${live.time} to ${live.end}`
    : next ? `No lecture now. Next: ${next.subject} at ${next.time}`
    : "No more lectures today");
}
setInterval(current, 20000);
current();

function show(entries, remove, room = "") {
  latest = entries;
  label = room && `${room}. `;
  current();
  $("table").replaceChildren(...DAYS.filter(d => entries.some(e => e.day === d)).flatMap(d => [
    Object.assign(document.createElement("h3"), { textContent: d }),
    ...entries.filter(e => e.day === d).sort((a, b) => a.time.localeCompare(b.time)).map(e => {
      const li = document.createElement("li");
      li.textContent = `${e.time}${e.end ? " to " + e.end : ""}  ${e.subject}`;
      if (remove) {
        const b = Object.assign(document.createElement("button"), { textContent: "Remove", type: "button" });
        b.onclick = () => remove(e);
        li.append(b);
      }
      return li;
    })
  ]));
}

export function teacherTimetable(students) {
  const rooms = [...new Set(students.map(room))].filter(Boolean);
  $("ttRoom").replaceChildren(...rooms.map(r => new Option(r)));
  const chosen = sessionStorage.getItem("room");
  if (rooms.includes(chosen)) $("ttRoom").value = chosen;
  let entries = [], stop, ready = false;
  const save = list => setDoc(doc(db, "timetables", $("ttRoom").value), { entries: list, updatedAt: Date.now() })
    .then(() => $("ttNote").textContent = "Saved. Students and parents will be alerted.")
    .catch(e => $("ttNote").textContent = e.message);
  const watch = () => {
    if (stop) stop();
    ready = false;
    if (!$("ttRoom").value) return;
    stop = onSnapshot(doc(db, "timetables", $("ttRoom").value), snap => {
      entries = snap.data()?.entries || [];
      ready = true;
      show(entries, e => save(entries.filter(x => x !== e)), $("ttRoom").value);
    }, e => $("ttNote").textContent = e.message);
  };
  $("ttRoom").onchange = watch;
  watch();
  $("ttForm").onsubmit = e => {
    e.preventDefault();
    if (!ready) { $("ttNote").textContent = "Add students first, or wait a moment."; return; }
    if ($("ttEnd").value <= $("ttTime").value) { $("ttNote").textContent = "End time must be after start time."; return; }
    save([...entries, { day: $("ttDay").value, time: $("ttTime").value, end: $("ttEnd").value, subject: $("ttSubject").value.trim() }]);
    $("ttSubject").value = "";
  };
}

export function familyTimetable(student, uid) {
  if (!room(student)) return;
  if ("Notification" in window) Notification.requestPermission();
  onSnapshot(doc(db, "timetables", room(student)), snap => {
    const data = snap.data();
    if (!data) return;
    show(data.entries);
    const key = "seen" + uid;
    if (Number(localStorage.getItem(key)) === data.updatedAt) return;
    $("alert").hidden = false;
    beep();
    try { new Notification("Timetable updated", { body: "Open the app to see it." }); } catch (e) {}
    $("alert").onclick = () => {
      localStorage.setItem(key, data.updatedAt);
      $("alert").hidden = true;
    };
  });
}
