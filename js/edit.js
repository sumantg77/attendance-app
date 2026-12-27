const fields = ["name", "roll", "className", "division", "dob", "blood", "phone", "email", "parent", "parentPhone", "address"];
const form = $("form");
let photo = "";

const current = () => students.find(s => s.id == $("who").value);

function fill() {
  const s = current();
  fields.forEach(f => form.elements[f].value = s[f] || "");
  photo = s.photo;
  $("preview").src = photo;
  $("note").textContent = "";
}

// Shrink the chosen picture so it fits in browser storage.
$("file").onchange = () => {
  const file = $("file").files[0];
  if (!file) return;
  const img = new Image();
  img.onload = () => {
    const size = Math.min(img.width, img.height);
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 300;
    canvas.getContext("2d").drawImage(img, (img.width - size) / 2, (img.height - size) / 2, size, size, 0, 0, 300, 300);
    photo = canvas.toDataURL("image/jpeg", .8);
    $("preview").src = photo;
    URL.revokeObjectURL(img.src);
    $("note").textContent = "Tap Save profile to keep this photo.";
  };
  img.onerror = () => $("note").textContent = "That file could not be opened. Choose a JPG or PNG.";
  img.src = URL.createObjectURL(file);
};

form.onsubmit = e => {
  e.preventDefault();
  const s = current();
  const data = { photo };
  fields.forEach(f => data[f] = form.elements[f].value.trim());
  data.roll = Number(data.roll);
  if (students.some(o => o !== s && o.roll === data.roll)) {
    $("note").textContent = "Another student already has this roll number.";
    return;
  }
  try {
    profiles[s.id] = data;
    localStorage.setItem("profiles", JSON.stringify(profiles));
  } catch (err) {
    $("note").textContent = "Could not save. Browser storage may be full or blocked.";
    return;
  }
  Object.assign(s, data);
  dispatchEvent(new CustomEvent("profile-saved", { detail: { photo: data.photo } }));
  $("who").selectedOptions[0].textContent = `${s.roll}. ${s.name}`;
  $("note").textContent = "Profile saved.";
};

$("who").addEventListener("change", fill);
fill();
