import { db, doc, getDoc, getDocs, collection, query, where, writeBatch } from "./firebase.js";
const $ = id => document.getElementById(id);
const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const TIMES = [["09:30","10:30"],["10:30","11:30"],["12:10","13:10"],["13:10","14:10"],["14:15","15:15"],["15:15","16:15"],["16:15","17:05"]];
// The MK FY B sheet: one line per day, one cell per time row; comma-separated subjects map to this classroom's configured batch order.
const SHEET = [
  "EGM,EDG,EDG|EGM,EDG,EDG|EGM|AMS|MPR,PCO,MPR|MPR,PCO,MPR|EDG",
  "CHEM|MPR|PHY|EDG|EDG,MPR,EGM|EDG,MPR,EGM|EGM",
  "PHY,CHEM,EDG|PHY,CHEM,EDG|MPR,EDG,PCO|MPR,EDG,PCO|AMS|MPR|LH",
  "AMS|CHEM|CHEM,PHY,MPR|CHEM,PHY,MPR|LH|AMS|EGM",
  "EDG,MPR,PHY|EDG,MPR,PHY|PCO,EGM,CHEM|PCO,EGM,CHEM|MPR|EGM|PHY",
  "EGM|AMS|EDG|CHEM/PHY|MPR|Mentor meet|Mentor meet"
].map(line => line.split("|"));
const GUESS = { EDG: "drawing", EGM: "mechanic", CHEM: "chem", PHY: "phys", AMS: "math", PCO: "communication" };
const minutes = t => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));

export async function quickFill(classList) {
  const roomOf = c => `${c.className} ${c.division}`.trim();
  const teachers = (await getDocs(query(collection(db, "admins"), where("role", "in", ["teacher", "subject", "both"])))).docs.map(d => ({ id: d.id, ...d.data() }));
  $("qRoom").replaceChildren(...classList.map(c => new Option(roomOf(c))));
  let week = DAYS.map(() => TIMES.map(() => ""));
  const chosen = {};
  const codes = () => [...new Set(week.flat().flatMap(c => c.split(",")).map(s => s.trim()).filter(s => s && s !== "-"))];
  const drawTeachers = () => $("qTeachers").replaceChildren(...codes().map(code => {
    const label = Object.assign(document.createElement("label"), { textContent: code });
    const select = document.createElement("select");
    select.append(new Option("No teacher", ""), ...teachers.map(t => new Option(t.name, t.id)));
    select.value = chosen[code] ?? teachers.find(t => GUESS[code] && (t.subject || "").toLowerCase().includes(GUESS[code]))?.id ?? "";
    chosen[code] = select.value;
    select.onchange = () => chosen[code] = select.value;
    label.append(select);
    return label;
  }));
  const drawDay = () => {
    const d = Number($("qDay").value);
    $("qGrid").replaceChildren(...TIMES.map(([from, to], i) => {
      const label = Object.assign(document.createElement("label"), { textContent: `${from} to ${to}` });
      const input = Object.assign(document.createElement("input"), { value: week[d][i], placeholder: "Free" });
      input.oninput = () => week[d][i] = input.value;
      input.onchange = drawTeachers;
      label.append(input);
      return label;
    }));
  };
  const load = async () => {
    const selectedRoom = $("qRoom").value;
    const selectedClass = classList.find(c => roomOf(c) === selectedRoom);
    const batches = Array.isArray(selectedClass?.batches) ? selectedClass.batches : [];
    const saved = (await getDoc(doc(db, "timetables", selectedRoom))).data()?.entries || [];
    week = DAYS.map(day => TIMES.map(([from, to]) => {
      const here = saved.filter(e => e.day === day && e.time <= from && to <= (e.end || ""));
      const whole = here.find(e => !e.batch);
      return whole ? whole.subject : here.length && batches.length
        ? batches.map(b => here.find(e => e.batch === b)?.subject || "-").join(",") : "";
    }));
    drawDay(); drawTeachers();
  };
  $("qDay").replaceChildren(...DAYS.map((d, i) => new Option(d, i)));
  $("qDay").onchange = drawDay;
  $("qRoom").onchange = load;
  $("qSheet").onclick = () => { week = SHEET.map(row => [...row]); drawDay(); drawTeachers(); $("qNote").textContent = "Sheet filled. Check the teachers, then save the week."; };
  $("qSave").onclick = async () => {
    const room = $("qRoom").value, c = classList.find(x => roomOf(x) === room);
    if (!c) return;
    if ($("qSave").textContent !== "Tap again to replace") { $("qSave").textContent = "Tap again to replace"; return; }
    $("qSave").textContent = "Save whole week";
    const entries = [];
    let batchConfigError = "";
    week.forEach((row, d) => {
      for (let i = 0; i < row.length; i++) {
        const text = row[i].trim();
        if (!text) continue;
        const time = TIMES[i][0];
        // The same text in back-to-back rows is one longer period.
        while (row[i + 1]?.trim() === text && TIMES[i + 1][0] === TIMES[i][1]) i++;
        const parts = text.split(",").map(s => s.trim());
        if (parts.length > 1 && parts.some((subject, n) => subject && subject !== "-" && !c.batches?.[n])) {
          batchConfigError = `Not saved. Configure at least ${parts.length} batches for ${room} before entering a practical with ${parts.length} subjects.`;
          return;
        }
        parts.forEach((subject, n) => {
          if (subject && subject !== "-") entries.push({ day: DAYS[d], time, end: TIMES[i][1], subject, batch: parts.length > 1 ? c.batches[n] : "" });
        });
      }
    });
    if (batchConfigError) { $("qNote").textContent = batchConfigError; return; }
    try {
      const all = (await getDocs(collection(db, "slots"))).docs;
      const batch = writeBatch(db), clashes = [];
      all.filter(s => s.data().room === room).forEach(s => batch.delete(doc(db, "slots", s.id)));
      entries.forEach((e, n) => {
        const t = teachers.find(x => x.id === chosen[e.subject]);
        if (!t) return;
        const slot = { teacher: t.id, room, className: c.className, division: c.division, batch: e.batch, subject: e.subject,
          day: DAYS.indexOf(e.day) + 1, from: minutes(e.time), to: minutes(e.end), start: e.time };
        if (all.some(s => { const v = s.data(); return v.room !== room && v.teacher === t.id && v.day === slot.day && v.from < slot.to && slot.from < v.to; }))
          clashes.push(`${t.name} ${e.day} ${e.time}`);
        e.slot = `${Date.now()}${n}`;
        e.teacherName = t.name;
        batch.set(doc(db, "slots", e.slot), slot);
      });
      if (clashes.length) { $("qNote").textContent = `Not saved. Teacher clash: ${clashes.join("; ")}`; return; }
      batch.set(doc(db, "timetables", room), { entries, updatedAt: Date.now() }, { merge: true });
      await batch.commit();
      $("qNote").textContent = `Saved ${entries.length} periods.`;
    } catch (err) { $("qNote").textContent = err.message; }
  };
  if (classList.length) await load();
}
