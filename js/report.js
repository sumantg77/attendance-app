import { db, doc, getDoc, getDocs, collection, query, where } from "./firebase.js";
const $ = id => document.getElementById(id);
const pad = n => String(n).padStart(2, "0");
const percent = list => list.length ? Math.round(list.filter(s => s === "Present").length / list.length * 100) : "";
// Quote every cell, and stop Excel reading a name as a formula.
const cell = v => `"${String(v).replace(/^[=+\-@]/, "'$&").replace(/"/g, '""')}"`;

export function monthlyReport(classList) {
  const roomOf = c => `${c.className} ${c.division}`.trim();
  $("rRoom").replaceChildren(...classList.map(c => new Option(roomOf(c))));
  const now = new Date();
  $("rMonth").value = `${now.getFullYear()}-${pad(now.getMonth() + 1)}`;
  $("rGet").onclick = async () => {
    const c = classList.find(x => roomOf(x) === $("rRoom").value), month = $("rMonth").value;
    if (!c || !month) return;
    const [y, m] = month.split("-").map(Number);
    $("rNote").textContent = "Preparing the report…";
    try {
      const found = await getDocs(query(collection(db, "students"), where("className", "==", c.className), where("division", "==", c.division)));
      const rows = await Promise.all(found.docs.map(d => d.data()).sort((a, b) => a.roll - b.roll).map(async s => {
        const roll = String(s.sid || s.roll), marks = {};
        const lectures = await getDocs(query(collection(db, "attendance", roll, "lectures"), where("y", "==", y), where("m", "==", m)));
        lectures.docs.forEach(x => { const v = x.data(); marks[`${month}-${pad(v.d)} ${v.time} ${v.subject}`] = v.status; });
        // A daily mark counts only on days with no lecture record, the same as in the app.
        const daily = (await getDoc(doc(db, "attendance", roll))).data() || {};
        Object.entries(daily).forEach(([date, status]) => {
          if (status && date.startsWith(month) && !Object.keys(marks).some(k => k.startsWith(date + " "))) marks[date] = status;
        });
        return { s, marks };
      }));
      const sessions = [...new Set(rows.flatMap(r => Object.keys(r.marks)))].sort();
      if (!sessions.length) { $("rNote").textContent = "No attendance recorded for that month."; return; }
      const subjectOf = k => k.length > 10 ? k.slice(17) : "";
      const subjects = [...new Set(sessions.map(subjectOf).filter(Boolean))].sort();
      const short = { Present: "P", Absent: "A", "On leave": "L" };
      const table = [["Roll", "Name", "Batch", ...sessions, "Present", "Absent", "Leave", ...subjects.map(x => x + " %"), "Total %", "Below 75%"]];
      rows.forEach(({ s, marks }) => {
        const all = Object.values(marks), count = v => all.filter(x => x === v).length, total = percent(all);
        table.push([s.roll, s.name, s.batch || "", ...sessions.map(k => short[marks[k]] || ""), count("Present"), count("Absent"), count("On leave"),
          ...subjects.map(x => percent(sessions.filter(k => subjectOf(k) === x && marks[k]).map(k => marks[k]))), total, total !== "" && total < 75 ? "Yes" : ""]);
      });
      const file = new Blob(["\ufeff" + table.map(r => r.map(cell).join(",")).join("\r\n")], { type: "text/csv" });
      const link = Object.assign(document.createElement("a"), { href: URL.createObjectURL(file), download: `Attendance ${$("rRoom").value.replace(/[\\/:]/g, "-")} ${month}.csv` });
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
      $("rNote").textContent = `Report downloaded for ${rows.length} students.`;
    } catch (e) { $("rNote").textContent = e.message; }
  };
}
