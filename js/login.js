import { auth, db, beep, doc, getDoc, setDoc, onSnapshot, onAuthStateChanged, createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut } from "./firebase.js";
const $ = id => document.getElementById(id);
let signup = false, waiting = false, stop = null, pendingProfile = null;

$("switch").onclick = () => {
  signup = !signup;
  $("extra").hidden = !signup;
  $("title").textContent = signup ? "Sign up" : "Log in";
  $("go").textContent = signup ? "Create account" : "Log in";
  $("switch").textContent = signup ? "I already have an account" : "New here? Sign up";
};

$("form").onsubmit = async e => {
  e.preventDefault();
  const email = $("email").value.trim(), password = $("password").value;
  $("note").textContent = "Please wait…";
  try {
    if (signup) {
      const name = $("name").value.trim(), roll = Number($("roll").value);
      if (!name || !roll) { $("note").textContent = "Enter your name and the student's roll number."; return; }
      pendingProfile = { name, roll, email, role: $("role").value, status: "pending" };
      await createUserWithEmailAndPassword(auth, email, password);
    } else await signInWithEmailAndPassword(auth, email, password);
  } catch (err) {
    pendingProfile = null;
    $("note").textContent = err.message.replace("Firebase: ", "");
  }
};

$("out").onclick = () => signOut(auth);

onAuthStateChanged(auth, async user => {
  if (stop) stop();
  stop = null;
  $("form").hidden = $("switch").hidden = !!user;
  $("out").hidden = !user;
  if (!user) { $("note").textContent = ""; return; }
  try {
    if ((await getDoc(doc(db, "admins", user.uid))).exists()) return location.replace("teacher.html");
    if (pendingProfile) await setDoc(doc(db, "users", user.uid), pendingProfile);
    pendingProfile = null;
    stop = onSnapshot(doc(db, "users", user.uid), snap => {
      const me = snap.data();
      if (!me) { $("note").textContent = "No request found for this account. Ask your teacher."; return; }
      if (me.status !== "approved") {
        waiting = true;
        $("note").textContent = "Waiting for your teacher to approve you. Keep this page open.";
        return;
      }
      const open = () => location.replace(me.role + ".html");
      if (!waiting) return open();
      $("tick").hidden = false;
      $("note").textContent = "Approved!";
      beep();
      setTimeout(open, 1500);
    });
  } catch (err) {
    $("note").textContent = err.message;
  }
});
