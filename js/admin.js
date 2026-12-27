import { auth, db, beep, doc, getDoc, getDocs, updateDoc, deleteDoc, onSnapshot, collection, query, where, writeBatch, onAuthStateChanged, signOut } from "./firebase.js";
const $ = id => document.getElementById(id);
const leave = () => location.replace("index.html");
$("logout").onclick = () => signOut(auth);
const fail = e => $("said").textContent = e.message;

function item(text, actions) {
  const li = document.createElement("li");
  li.textContent = text;
  actions.forEach(([label, run]) => {
    const b = document.createElement("button");
    b.textContent = label;
    b.onclick = () => {
      if (label === "Remove access" && b.textContent === label) { b.textContent = "Tap again to remove"; return; }
      run().catch(fail);
    };
    li.append(b);
  });
  return li;
}

onAuthStateChanged(auth, async user => {
  if (!user) return leave();
  if ((await getDoc(doc(db, "admins", user.uid))).data()?.role !== "admin") return leave();
  document.body.hidden = false;

  onSnapshot(query(collection(db, "users"), where("status", "==", "pending")), snap => {
    if (snap.docChanges().some(c => c.type === "added")) beep();
    $("pending").replaceChildren(...snap.docs.map(d => {
      const u = d.data();
      const approveAs = role => async () => {
        const batch = writeBatch(db);
        batch.set(doc(db, "admins", d.id), { role, name: u.name, username: u.username });
        batch.update(d.ref, { status: "approved" });
        await batch.commit();
      };
      const actions = u.role === "teacher"
        ? [["Approve as class teacher", approveAs("teacher")], ["Approve as subject teacher", approveAs("subject")]]
        : [["Approve", () => updateDoc(d.ref, { status: "approved" })]];
      return item(`${u.name} (${u.role}) @${u.username} ${u.roll || ""}`, [...actions, ["Reject", () => deleteDoc(d.ref)]]);
    }));
  }, fail);

  onSnapshot(collection(db, "admins"), snap => $("staff").replaceChildren(...snap.docs.filter(d => d.id !== user.uid).map(d => {
    const t = d.data();
    return item(`${t.name || d.id}: ${t.role === "teacher" ? "class teacher" : t.role + " teacher"}`, [["Remove access", async () => {
      const batch = writeBatch(db);
      batch.delete(d.ref);
      batch.delete(doc(db, "users", d.id));
      await batch.commit();
    }]]);
  })), fail);

  $("find").onsubmit = async e => {
    e.preventDefault();
    const found = await getDocs(query(collection(db, "users"), where("username", "==", $("who").value.trim().toLowerCase())));
    $("found").replaceChildren(...found.docs.filter(d => d.data().role !== "teacher").map(d =>
      item(`${d.data().name} (${d.data().role}), roll ${d.data().roll}`, [["Remove access", async () => {
        await deleteDoc(d.ref);
        $("found").replaceChildren();
        $("said").textContent = "Access removed.";
      }]])));
    $("said").textContent = found.empty ? "No such username." : "";
  };
});
