import { auth, db, beep, doc, getDoc, setDoc, updateDoc, onSnapshot, collection, query, where, deleteField, onAuthStateChanged, signOut } from "./firebase.js";
const role = document.body.dataset.role;
const leave = () => location.replace("index.html");
document.getElementById("logout").onclick = () => signOut(auth);

onAuthStateChanged(auth, async user => {
  if (!user) return leave();
  if (role === "teacher") {
    if (!(await getDoc(doc(db, "admins", user.uid))).exists()) return leave();
    document.body.hidden = false;
    teacher();
  } else {
    const me = (await getDoc(doc(db, "users", user.uid))).data();
    if (!me || me.status !== "approved" || me.role !== role) return leave();
    await family(me);
  }
});

function teacher() {
  // Send today's marks online for students and parents.
  const push = () => {
    const d = new Date();
    const key = [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, "0")).join("-");
    const today = (JSON.parse(localStorage.getItem("history")) || {})[key];
    if (!today) return;
    students.forEach(s => setDoc(doc(db, "attendance", String(s.id)), { [key]: today[s.id] || deleteField() }, { merge: true }));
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
      const match = students.find(s => s.id === u.roll);
      li.textContent = `🔔 ${u.name} (${u.role}), roll ${u.roll}: ${match ? match.name : "no such student"}. @${u.username} ${u.email}`;
      b.textContent = "Approve";
      b.onclick = () => updateDoc(d.ref, { status: "approved" });
      li.append(b);
      return li;
    }));
  });
}

async function family(me) {
  const record = (await getDoc(doc(db, "attendance", String(me.roll)))).data() || {};
  localStorage.setItem("history", JSON.stringify(Object.fromEntries(
    Object.entries(record).map(([day, status]) => [day, { [me.roll]: status }]))));
  const files = ["students", "profile", "view"].concat(role === "student" ? ["edit"] : []);
  const who = document.getElementById("who");
  for (const [i, f] of files.entries()) {
    await new Promise(done => {
      const s = document.createElement("script");
      s.src = `js/${f}.js`;
      s.onload = done;
      document.body.append(s);
    });
    // Lock the page to this account's own student.
    if (f === "view") {
      who.value = me.roll;
      who.disabled = true;
      who.dispatchEvent(new Event("change"));
    }
  }
  document.body.hidden = false;
}
