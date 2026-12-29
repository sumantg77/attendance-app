import { db, beep, doc, setDoc, deleteDoc, getDocs, collection, query, where, onSnapshot } from "./firebase.js";
const $ = id => document.getElementById(id);
const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const room = s => `${s.className} ${s.division}`.trim();

// "Current lecture" card at the top of the Home tab, refreshed every 20 seconds.
let latest = [], label = "";
const now = Object.assign(document.createElement("p"), { className: "tile" });
document.querySelector("[data-tab]").prepend(now);

const name = e => (e.batch ? `${e.batch} ` : "") + e.subject + (e.teacherName ? ` (${e.teacherName})` : "");
function current() {
  const d = new Date();
  const day = ["Sunday", ...DAYS][d.getDay()];
  const time = d.toTimeString().slice(0, 5);
  const today = latest.filter(e => e.day === day).sort((a, b) => a.time.localeCompare(b.time));
  const live = today.filter(e => e.end && e.time <= time && time < e.end);
  const next = today.find(e => e.time > time);
  now.textContent = label + (live.length ? `Now: ${live.map(name).join(", ")} (${live[0].time} to ${live[0].end})`
    : next ? `No lecture now. Next: ${today.filter(e => e.time === next.time).map(name).join(", ")} at ${next.time}`
    : "No more lectures today");
}
setInterval(current, 20000);
current();

// Split an old one-line practical such as "B1-EGM B2-EDG B3-EDG" into one entry per batch.
function expand(entries) {
  return entries.flatMap(e => {
    if (e.batch || !/\bB\d\b/i.test(e.subject)) return [e];
    const parts = [...e.subject.matchAll(/\b(B\d)\b\s*[-:]?\s*(.*?)(?=[\s,;\/]*\bB\d\b|$)/gi)];
    return parts.map(p => ({ ...e, batch: p[1].toUpperCase(), subject: p[2], src: e }));
  });
}

function show(list, remove, room = "", mine = null, edit = null) {
  // mine is the student's batch; null means the teacher, who sees every batch.
  const entries = expand(list).filter(e => mine === null || !e.batch || e.batch === mine);
  latest = entries;
  label = room && `${room}. `;
  current();
  const legend = document.createElement("p");
  legend.className = "legend";
  legend.append(
    Object.assign(document.createElement("span"), { className: "lec", textContent: "Lecture" }),
    Object.assign(document.createElement("span"), { className: "prac", textContent: "Practical" }),
    mine === null ? "" : mine ? ` Your batch: ${mine}` : " No batch set. Ask your teacher to add yours.");
  $("table").replaceChildren(legend, ...DAYS.filter(d => entries.some(e => e.day === d)).map(d => {
    const block = document.createElement("details");
    block.open = d === ["Sunday", ...DAYS][new Date().getDay()];
    block.append(Object.assign(document.createElement("summary"), { textContent: d }), ...entries.filter(e => e.day === d).sort((a, b) => a.time.localeCompare(b.time) || (a.batch || "").localeCompare(b.batch || "")).map(e => {
      const li = document.createElement("li");
      li.className = e.batch ? "prac" : "lec";
      li.textContent = `${e.time}${e.end ? " to " + e.end : ""}  ${name(e)}`;
      if (edit) {
        const b = Object.assign(document.createElement("button"), { textContent: "Edit", type: "button" });
        b.onclick = () => edit(e);
        li.append(b);
      }
      if (remove) {
        const b = Object.assign(document.createElement("button"), { textContent: "Remove", type: "button" });
        b.onclick = () => remove(e.src || e);
        li.append(b);
      }
      return li;
    }));
    return block;
  }));
}

export function teacherTimetable(students) {
  const rooms = [...new Set(students.map(room))].filter(Boolean);
  $("ttRoom").replaceChildren(...rooms.map(r => new Option(r)));
  const chosen = sessionStorage.getItem("room");
  if (rooms.includes(chosen)) $("ttRoom").value = chosen;
  let entries = [], stop, ready = false, editing = null;
  const button = $("ttForm").querySelector("button");
  const done = () => { editing = null; button.textContent = "Add period"; };
  // Load a saved period back into the form.
  const edit = e => {
    editing = e;
    [...document.querySelectorAll(".seg button")].find(b => b.textContent === "Add period")?.click();
    $("ttDay").value = e.day;
    $("ttTime").value = e.time;
    $("ttEnd").value = e.end || "";
    $("ttTeacher").value = [...$("ttTeacher").options].find(o => o.text === e.teacherName)?.value || "";
    const inputs = [$("ttSubject"), ...$("ttBatches").querySelectorAll("input")];
    inputs.forEach(i => i.value = i.name === e.batch || (!e.batch && i === $("ttSubject")) ? e.subject : "");
    button.textContent = "Save changes";
    $("ttNote").textContent = "Change the details, then tap Save changes.";
    $("ttForm").scrollIntoView();
  };
  const save = list => setDoc(doc(db, "timetables", $("ttRoom").value), { entries: list, updatedAt: Date.now() }, { merge: true })
    .then(() => $("ttNote").textContent = "Saved. Students and parents will be alerted.")
    .catch(e => $("ttNote").textContent = e.message);
  // One subject box for each batch of the chosen classroom.
  const boxes = () => {
    const c = students.find(x => room(x) === $("ttRoom").value);
    const batches = c?.batches?.length ? c.batches : ["B1", "B2", "B3"];
    $("ttBatches").replaceChildren(...batches.map(b => {
      const l = Object.assign(document.createElement("label"), { textContent: `${b} practical` });
      l.append(Object.assign(document.createElement("input"), { name: b }));
      return l;
    }));
  };
  getDocs(query(collection(db, "admins"), where("role", "in", ["teacher", "subject", "both"]))).then(found =>
    $("ttTeacher").replaceChildren(new Option("Not assigned", ""), ...found.docs.map(t => new Option(t.data().name, t.id))));
  $("classTeacher").onchange = () => setDoc(doc(db, "timetables", $("ttRoom").value),
    { classTeacher: $("classTeacher").value.trim(), entries, updatedAt: Date.now() }, { merge: true });
  const watch = () => {
    done();
    boxes();
    if (stop) stop();
    ready = false;
    if (!$("ttRoom").value) return;
    stop = onSnapshot(doc(db, "timetables", $("ttRoom").value), snap => {
      entries = snap.data()?.entries || [];
      $("classTeacher").value = snap.data()?.classTeacher || "";
      ready = true;
      show(entries, e => {
        if (e.slot) deleteDoc(doc(db, "slots", e.slot));
        save(entries.filter(x => x !== e));
      }, $("ttRoom").value, null, edit);
    }, e => $("ttNote").textContent = e.message);
  };
  $("ttRoom").onchange = watch;
  watch();
  $("ttForm").onsubmit = async e => {
    e.preventDefault();
    if (!ready) { $("ttNote").textContent = "Add students first, or wait a moment."; return; }
    if ($("ttEnd").value <= $("ttTime").value) { $("ttNote").textContent = "End time must be after start time."; return; }
    const slot = { day: $("ttDay").value, time: $("ttTime").value, end: $("ttEnd").value };
    const inputs = [...$("ttBatches").querySelectorAll("input")];
    const added = [{ name: "", value: $("ttSubject").value }, ...inputs]
      .filter(i => i.value.trim()).map(i => ({ ...slot, batch: i.name, subject: i.value.trim() }));
    if (!added.length) { $("ttNote").textContent = "Type a subject first."; return; }
    const old = editing ? editing.src || editing : null;
    const from = $("ttTime").value, to = $("ttEnd").value, day = $("ttDay").value;
    const overlaps = (a, b) => a < to && from < b;
    const busy = entries.find(x => x !== old && x.day === day && overlaps(x.time, x.end || x.time)
      && added.some(n => !n.batch || !x.batch || n.batch === x.batch));
    if (busy) { $("ttNote").textContent = `Clash: this class already has ${busy.subject} at ${busy.time}.`; return; }
    const who = $("ttTeacher").value;
    if (who) {
      const mins = t => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
      const theirs = await getDocs(query(collection(db, "slots"), where("teacher", "==", who)));
      const other = theirs.docs.map(d => d.data()).find(s => s.room !== $("ttRoom").value
        && s.day === DAYS.indexOf(day) + 1 && s.from < mins(to) && mins(from) < s.to);
      if (other) { $("ttNote").textContent = `Clash: this teacher is in ${other.room} then.`; return; }
    }
    const uid = $("ttTeacher").value, c = students.find(x => room(x) === $("ttRoom").value);
    const minutes = t => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
    if (uid) added.forEach((e, i) => {
      e.slot = `${Date.now()}${i}`;
      e.teacherName = $("ttTeacher").selectedOptions[0].text;
      setDoc(doc(db, "slots", e.slot), {
        teacher: uid, room: room(c), className: c.className, division: c.division, batch: e.batch, subject: e.subject,
        day: DAYS.indexOf(e.day) + 1, from: minutes(e.time), to: minutes(e.end), start: e.time
      }).catch(err => $("ttNote").textContent = err.message);
    });
    let kept = entries;
    if (editing) {
      const original = editing.src || editing;
      kept = entries.filter(x => x !== original);
      // Keep the other batches of an old one-line practical.
      if (editing.src) kept = kept.concat(expand([original]).filter(x => x.batch !== editing.batch).map(({ src, ...x }) => x));
      if (editing.slot) deleteDoc(doc(db, "slots", editing.slot)).catch(err => $("ttNote").textContent = err.message);
      done();
    }
    save([...kept, ...added]);
    [$("ttSubject"), ...inputs].forEach(i => i.value = "");
  };
}

export function familyTimetable(student, uid) {
  if (!room(student)) return;
  if ("Notification" in window) Notification.requestPermission();
  onSnapshot(doc(db, "timetables", room(student)), snap => {
    const data = snap.data();
    if (!data) return;
    show(data.entries || [], null, "", student.batch || "");
    $("classTeacher").textContent = `Class teacher: ${data.classTeacher || "not set yet"}`;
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
