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
  const username = $("username").value.trim().toLowerCase(), password = $("password").value;
  if (!/^[a-z0-9_]{3,20}$/.test(username)) {
    $("note").textContent = "Username: 3 to 20 letters, numbers or underscores, with no spaces.";
    return;
  }
  // Firebase needs an email to log in, so one is made from the username.
  const login = `${username}@attendance.example.com`;
  $("note").textContent = "Please wait…";
  try {
    if (signup) {
      const name = $("name").value.trim(), roll = Number($("roll").value);
      if (!name || (!roll && $("role").value !== "teacher")) { $("note").textContent = "Enter your name and the student's roll number."; return; }
      pendingProfile = { name, roll, username, email: $("contact").value.trim(), role: $("role").value, status: "pending" };
      await createUserWithEmailAndPassword(auth, login, password);
    } else await signInWithEmailAndPassword(auth, login, password);
  } catch (err) {
    pendingProfile = null;
    $("note").textContent =
      err.code === "auth/email-already-in-use" ? "That username is taken. Try another." :
      err.code === "auth/invalid-credential" ? "Wrong username or password." :
      err.message.replace("Firebase: ", "");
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
