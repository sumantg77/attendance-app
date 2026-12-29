import { auth, db, doc, getDoc, addDoc, collection, query, where, onSnapshot, onAuthStateChanged } from "./firebase.js";
const make = (tag, props = {}) => Object.assign(document.createElement(tag), props);

const offline = make("p", { className: "offline", textContent: "You are offline. Changes are not uploaded yet." });
const net = () => offline.hidden = navigator.onLine;
addEventListener("online", net);
addEventListener("offline", net);
net();
document.querySelector("main").prepend(offline);
const fab = make("button", { id: "fab", innerHTML: "<span>📌</span>Notice" });
const panel = make("div", { id: "panel", hidden: true });
const list = make("ul"), text = make("textarea", { hidden: true, placeholder: "Write today's notice" });
const write = make("button", { textContent: "Write", hidden: true }), close = make("button", { textContent: "Close" });
const note = make("p"), row = make("div", { className: "row" });
text.setAttribute("aria-label", "Notice");
row.append(write, close);
panel.append(make("h2", { textContent: "Today's notice board" }), list, text, note, row);
(document.querySelector("header") || document.body).append(fab);
document.body.append(panel);
fab.onclick = () => panel.hidden = !panel.hidden;
close.onclick = () => panel.hidden = true;

onAuthStateChanged(auth, async user => {
  if (!user) return;
  const staff = (await getDoc(doc(db, "admins", user.uid))).data();
  write.hidden = !staff;
  write.onclick = async () => {
    if (text.hidden) { text.hidden = false; write.textContent = "Publish"; text.focus(); return; }
    const body = text.value.trim();
    if (!body) return;
    try {
      await addDoc(collection(db, "notices"), { text: body, by: staff.name || "Teacher", uid: user.uid, at: Date.now() });
      text.value = note.textContent = "";
      text.hidden = true;
      write.textContent = "Write";
    } catch (e) { note.textContent = e.message; }
  };

  // Only today's notices are shown. The board starts empty each new day.
  let day, stop;
  const watch = () => {
    const today = new Date().setHours(0, 0, 0, 0);
    if (today === day) return;
    day = today;
    if (stop) stop();
    stop = onSnapshot(query(collection(db, "notices"), where("at", ">=", today)), snap => {
      const items = snap.docs.map(d => d.data()).sort((a, b) => b.at - a.at)
        .map(n => make("li", { textContent: `${n.text} (${n.by})` }));
      list.replaceChildren(...(items.length ? items : [make("li", { textContent: "No notices today." })]));
    }, e => note.textContent = e.message);
  };
  watch();
  setInterval(watch, 60000);
});
