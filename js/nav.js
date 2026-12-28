// Bottom bar: one button for each <section data-tab="Label">.
const tabs = [...document.querySelectorAll("[data-tab]")];
const bar = document.createElement("nav");
function show(n) {
  tabs.forEach((t, i) => t.hidden = i !== n);
  [...bar.children].forEach((b, i) => b.classList.toggle("on", i === n));
  sessionStorage.setItem("tab" + location.pathname, n);
  scrollTo(0, 0);
}
tabs.forEach((t, i) => {
  const b = document.createElement("button");
  b.textContent = t.dataset.tab;
  b.onclick = () => show(i);
  bar.append(b);
});
document.body.append(bar);
show(Number(sessionStorage.getItem("tab" + location.pathname)) || 0);

// Sub-sections: elements with data-sub inside one parent become a switch.
for (const parent of new Set([...document.querySelectorAll("[data-sub]")].map(x => x.parentElement))) {
  const parts = [...parent.children].filter(x => x.dataset.sub);
  const seg = document.createElement("div");
  seg.className = "seg";
  const pick = n => parts.forEach((p, i) => { p.hidden = i !== n; seg.children[i].classList.toggle("on", i === n); });
  parts.forEach((p, i) => seg.append(Object.assign(document.createElement("button"), { type: "button", textContent: p.dataset.sub, onclick: () => pick(i) })));
  parts[0].before(seg);
  pick(0);
}

// Ring chart of present, absent and leave.
function donut(p, a, l, total) {
  const el = document.getElementById("donut");
  if (!el) return;
  const x = total ? p / total * 100 : 0, y = x + (total ? a / total * 100 : 0), z = y + (total ? l / total * 100 : 0);
  el.style.background = `conic-gradient(#2ee59d 0 ${x}%, #ff4d6d 0 ${y}%, #ffc53d 0 ${z}%, rgba(255,255,255,.1) 0)`;
  el.firstElementChild.textContent = total ? Math.round(x) + "%" : "–";
}
