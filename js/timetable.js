import { db, beep, doc, setDoc, onSnapshot } from "./firebase.js";
const $ = id => document.getElementById(id);
const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const room = s => `${s.className} ${s.division}`.trim();

function show(entries, remove) {
  $("table").replaceChildren(...DAYS.filter(d => entries.some(e => e.day === d)).flatMap(d => [
    Object.assign(document.createElement("h3"), { textContent: d }),
    ...entries.filter(e => e.day === d).sort((a, b) => a.time.localeCompare(b.time)).map(e => {
      const li = document.createElement("li");
      li.textContent = `${e.time}  ${e.subject}`;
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
      show(entries, e => save(entries.filter(x => x !== e)));
    }, e => $("ttNote").textContent = e.message);
  };
  $("ttRoom").onchange = watch;
  watch();
  $("ttForm").onsubmit = e => {
    e.preventDefault();
    if (!ready) { $("ttNote").textContent = "Add students first, or wait a moment."; return; }
    save([...entries, { day: $("ttDay").value, time: $("ttTime").value, subject: $("ttSubject").value.trim() }]);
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
