const $ = id => document.getElementById(id);
let records = {};
try { records = JSON.parse(localStorage.getItem("history")) || {}; } catch (e) {}

students.forEach(s => $("who").add(new Option(`${s.roll}. ${s.name}`, s.id)));

function line(tag, text) {
  const el = document.createElement(tag);
  el.textContent = text;
  return el;
}

function draw() {
  const roll = $("who").value;
  const days = Object.keys(records).filter(d => records[d][roll]).filter((d, _, all) => d.length > 10 || !all.some(x => x.startsWith(d + " "))).sort().reverse();
  const count = s => days.filter(d => records[d][roll] === s).length;
  const d = new Date();
  const today = [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, "0")).join("-");
  $("today").textContent = `Today: ${days.filter(x => x.startsWith(today)).map(x => records[x][roll]).join(", ") || "Not marked yet"}`;
  const percent = days.length ? Math.round(count("Present") / days.length * 100) + "%" : "No records";
  $("stats").replaceChildren(
    line("div", `Attendance: ${percent}`),
    line("div", `Absent: ${count("Absent")}`),
    line("div", `Leave: ${count("On leave")}`));
  donut(count("Present"), count("Absent"), count("On leave"), days.length);
  $("days").replaceChildren(...days.map(x => {
    const li = line("li", `${x}: ${records[x][roll]}`);
    li.dataset.status = records[x][roll];
    return li;
  }));
}

$("who").onchange = draw;
draw();
