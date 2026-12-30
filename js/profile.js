// Puts students' own edits on top of the list in students.js.
// "id" never changes, so attendance history survives a new roll number.
let profiles = {};
try { profiles = JSON.parse(localStorage.getItem("profiles")) || {}; } catch (e) {}
students.forEach(s => {
  s.id = s.sid || String(s.roll);
  Object.assign(s, profiles[s.id]);
});
