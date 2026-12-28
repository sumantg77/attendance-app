const $ = id => document.getElementById(id);
const card = $("card");
const today = new Date().toDateString();
const roster = students.map(s => s.id).join(",");
let marks = [];
try {
  const saved = JSON.parse(localStorage.getItem("attendance:" + sessionStorage.getItem("room")));
  if (saved && saved.date === today && saved.roster === roster) marks = saved.marks;
} catch (e) {}
function save() {
  try {
    localStorage.setItem("attendance:" + sessionStorage.getItem("room"), JSON.stringify({ date: today, roster, marks }));
    const history = JSON.parse(localStorage.getItem("history")) || {};
    const d = new Date();
    const key = [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, "0")).join("-");
    const day = history[key] || {};
    students.forEach(s => delete day[s.id]); // keep other classes' marks
    history[key] = Object.assign(day, Object.fromEntries(marks.map((m, n) => [students[n].id, m])));
    localStorage.setItem("history", JSON.stringify(history));
    dispatchEvent(new Event("attendance-saved"));
  } catch (e) {}
}
if (marks.length) save();
let start = null;

function report() {
  const count = s => marks.filter(m => m === s).length;
  const names = s => students.filter((_, n) => marks[n] === s).map(p => `${p.roll}. ${p.name}`).join("\n") || "None";
  return `Attendance report, ${new Date().toLocaleDateString("en-IN")}
Class: ${sessionStorage.getItem("room")}
Total: ${students.length}
Present: ${count("Present")}
Absent: ${count("Absent")}
On leave: ${count("On leave")}

Absent students:
${names("Absent")}

On leave:
${names("On leave")}`;
}

function link() {
  $("wa").href = "https://wa.me/?text=" + encodeURIComponent($("msg").value);
}

function draw() {
  const i = marks.length;
  const done = i === students.length;
  card.hidden = $("marks").hidden = $("all").hidden = done;
  card.style.transform = "";
  glow(null);
  $("stats").replaceChildren(...["Present", "Absent", "On leave"].map(s => {
    const box = document.createElement("div");
    box.textContent = `${s}: ${marks.filter(m => m === s).length}`;
    return box;
  }));
  donut(marks.filter(m => m === "Present").length, marks.filter(m => m === "Absent").length, marks.filter(m => m === "On leave").length, students.length);
  $("report").hidden = !done;
  if (done) {
    $("msg").value = report();
    link();
  }
  $("undo").disabled = i === 0;
  $("count").textContent = done ? "All students marked" : `Student ${i + 1} of ${students.length}`;
  const student = students[i];
  if (student) {
    const photo = $("photo");
    photo.hidden = false;
    photo.onerror = () => { photo.hidden = true; }; // no photo file yet
    photo.src = student.photo;
    $("name").textContent = student.name;
    $("info").textContent = `Class: ${student.className}   Division: ${student.division}`;
    $("roll").textContent = `Roll no: ${student.roll}`;
  }
  $("list").replaceChildren(...marks.map((status, n) => {
    const item = document.createElement("li");
    item.textContent = `${students[n].roll}. ${students[n].name}: ${status}`;
    return item;
  }));
}

let busy = false;

function glow(status) {
  card.dataset.glow = status || "";
}

// Throw the card off screen, then show the next student.
function mark(status, x = 0, y = 0, speed = 1.5) {
  if (busy || marks.length >= students.length) return;
  busy = true;
  glow(status);
  const tx = status === "Present" ? innerWidth : status === "Absent" ? -innerWidth : x;
  const ty = status === "On leave" ? -innerHeight : y;
  const time = Math.min(320, Math.max(140, Math.hypot(tx - x, ty - y) / speed));
  const fly = card.animate(
    [{ transform: place(x, y) }, { transform: place(tx, ty), opacity: 0 }],
    { duration: time, easing: "ease-out", fill: "forwards" }
  );
  fly.onfinish = () => {
    marks.push(status);
    save();
    fly.cancel();
    busy = false;
    draw();
    if (!card.hidden) card.animate([{ transform: "scale(.92)", opacity: 0 }, { transform: "none", opacity: 1 }], 150);
  };
}

function place(x, y) {
  return `translate3d(${x}px, ${y}px, 0) rotate(${x / 18}deg)`;
}

function direction(x, y) {
  if (y < -80 && -y > Math.abs(x)) return "On leave";
  if (x > 80) return "Present";
  if (x < -80) return "Absent";
  return null;
}

let trail = []; // recent finger positions, used to measure swipe speed

card.onpointerdown = e => {
  if (busy) return;
  start = [e.clientX, e.clientY];
  trail = [e];
  card.setPointerCapture(e.pointerId);
};
card.onpointermove = e => {
  if (!start) return;
  const x = e.clientX - start[0], y = e.clientY - start[1];
  card.style.transform = place(x, y);
  glow(direction(x, y));
  trail.push(e);
  while (e.timeStamp - trail[0].timeStamp > 100) trail.shift();
};
card.onpointerup = e => {
  if (!start) return;
  const x = e.clientX - start[0], y = e.clientY - start[1];
  const first = trail.find(p => e.timeStamp - p.timeStamp <= 100) || e;
  const dt = Math.max(16, e.timeStamp - first.timeStamp);
  const vx = (e.clientX - first.clientX) / dt, vy = (e.clientY - first.clientY) / dt;
  // A quick flick counts even if the card has not moved far.
  const status = direction(x + vx * 150, y + vy * 150);
  start = null;
  if (status) return mark(status, x, y, Math.max(1, Math.hypot(vx, vy)));
  card.style.transform = "";
  glow(null);
  card.animate([{ transform: place(x, y) }, { transform: "none" }], { duration: 300, easing: "cubic-bezier(.2, 1.5, .4, 1)" });
};
card.onpointercancel = () => { start = null; draw(); };

document.querySelectorAll("[data-s]").forEach(b => b.onclick = () => mark(b.dataset.s));
$("msg").oninput = link;
$("all").onclick = () => {
  if (busy) return;
  while (marks.length < students.length) marks.push("Present");
  save();
  draw();
};
$("undo").onclick = () => { if (busy) return; marks.pop(); save(); draw(); };
draw();
