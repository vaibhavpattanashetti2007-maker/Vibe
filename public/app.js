const $ = (selector, scope = document) => scope.querySelector(selector);
const $$ = (selector, scope = document) => [...scope.querySelectorAll(selector)];

const subjectIcons = {
  Anatomy: "✚", Physiology: "♡", Biochemistry: "⌬", Pathology: "◉",
  Pharmacology: "♧", Microbiology: "◌", "Forensic Medicine": "⚖",
  "Community Medicine": "⌂", "Other Subjects": "⋯"
};

let state = { subjects: [], materials: [] };
let isAdmin = false;

async function loadMaterials() {
  const response = await fetch("/api/materials");
  state = await response.json();
  renderSubjects();
  renderMaterials();
  renderAdminSubjects();
  renderManageList();
}

function escapeHtml(value = "") {
  return String(value).replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" })[char]);
}

function renderSubjects(filter = "") {
  const subjects = filter ? state.subjects.filter(subject => subject.toLowerCase().includes(filter.toLowerCase())) : state.subjects.slice(0, 9);
  $("#subjectGrid").innerHTML = subjects.map(subject => {
    const count = state.materials.filter(material => material.subject === subject).length;
    return `<button class="subject-card" data-subject="${escapeHtml(subject)}">
      <span class="subject-icon">${subjectIcons[subject] || "＋"}</span>
      <span><strong>${escapeHtml(subject)}</strong><small>${count} ${count === 1 ? "resource" : "resources"}</small></span>
    </button>`;
  }).join("") || `<div class="empty-state">No subjects found</div>`;
  $$(".subject-card").forEach(card => card.addEventListener("click", () => {
    $("#subjectFilter").value = card.dataset.subject;
    renderMaterials();
    $("#materials").scrollIntoView({ behavior: "smooth" });
  }));

  const filterSelect = $("#subjectFilter");
  const current = filterSelect.value;
  filterSelect.innerHTML = `<option value="">All subjects</option>` + state.subjects.map(subject => `<option>${escapeHtml(subject)}</option>`).join("");
  filterSelect.value = current;
}

function renderMaterials() {
  const query = $("#searchInput").value.trim().toLowerCase();
  const subject = $("#subjectFilter").value;
  const year = $("#yearFilter").value;
  const filtered = state.materials.filter(material => {
    const haystack = `${material.title} ${material.subject} ${material.type} ${material.description} ${material.filename}`.toLowerCase();
    return (!query || haystack.includes(query)) && (!subject || material.subject === subject) && (!year || material.year === year);
  });
  $("#materialsGrid").innerHTML = filtered.map(material => `
    <article class="material-card">
      <div class="file-icon">PDF
        <svg viewBox="0 0 24 24"><path d="M6 3h8l4 4v14H6z" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M14 3v5h5" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>
      </div>
      <div class="material-content">
        <div class="material-meta"><span>${escapeHtml(material.subject)}</span><b>•</b><span>${escapeHtml(material.year)}</span></div>
        <h3>${escapeHtml(material.title)}</h3>
        <p>${escapeHtml(material.description || material.type)}</p>
      </div>
      <div class="material-actions">
        <span>${escapeHtml(material.size)} · ${escapeHtml(material.added)}</span>
        ${material.external ? `<button data-demo="${escapeHtml(material.id)}">View</button>` : `<button data-download="${escapeHtml(material.id)}">View / Download</button>`}
      </div>
    </article>
  `).join("") || `<div class="empty-state"><strong>No materials found</strong><p>Try another subject, year or search term.</p></div>`;

  $$("[data-demo]").forEach(button => button.addEventListener("click", () => showToast("Demo material — upload a file from the admin dashboard")));
  $$("[data-download]").forEach(button => button.addEventListener("click", () => window.open(`/api/material/${button.dataset.download}`, "_blank")));
}

function renderAdminSubjects() {
  $("#uploadSubject").innerHTML = state.subjects.map(subject => `<option>${escapeHtml(subject)}</option>`).join("");
}

function renderManageList() {
  $("#manageCount").textContent = `${state.materials.length} ${state.materials.length === 1 ? "material" : "materials"}`;
  $("#manageList").innerHTML = state.materials.map(material => `
    <div class="manage-row">
      <div><strong>${escapeHtml(material.title)}</strong><span>${escapeHtml(material.subject)} · ${escapeHtml(material.type)}</span></div>
      <span>${escapeHtml(material.size)}</span>
      ${material.external ? `<button disabled title="Demo item">Demo</button>` : `<button data-delete="${escapeHtml(material.id)}">Delete</button>`}
    </div>
  `).join("") || `<div class="empty-state">No uploaded materials</div>`;
  $$("[data-delete]").forEach(button => button.addEventListener("click", async () => {
    if (!confirm("Delete this material permanently?")) return;
    const response = await fetch(`/api/materials/${button.dataset.delete}`, { method: "DELETE" });
    if (response.ok) { showToast("Material deleted"); await loadMaterials(); }
  }));
}

function showToast(message) {
  const toast = $("#toast");
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => toast.classList.remove("show"), 2600);
}

$("#searchForm").addEventListener("submit", event => {
  event.preventDefault();
  renderMaterials();
  $("#materials").scrollIntoView({ behavior: "smooth" });
});
$("#searchInput").addEventListener("input", renderMaterials);
$("#subjectFilter").addEventListener("change", renderMaterials);
$("#yearFilter").addEventListener("change", renderMaterials);
$("#viewAllSubjects").addEventListener("click", () => renderSubjects());

$("#adminButton").addEventListener("click", () => isAdmin ? openAdmin() : $("#loginModal").hidden = false);
$("#closeLogin").addEventListener("click", () => $("#loginModal").hidden = true);
$("#closeAdmin").addEventListener("click", () => $("#adminModal").hidden = true);
$("#loginModal").addEventListener("click", event => { if (event.target === event.currentTarget) event.currentTarget.hidden = true; });
$("#adminModal").addEventListener("click", event => { if (event.target === event.currentTarget) event.currentTarget.hidden = true; });

function openAdmin() { $("#adminModal").hidden = false; }

$("#loginForm").onsubmit = async event => {
  event.preventDefault();
  const password = $("#password").value;
  const response = await fetch("/api/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password }) });
  if (response.ok) {
    isAdmin = true;
    $("#loginModal").hidden = true;
    $("#password").value = "";
    $("#loginError").textContent = "";
    openAdmin();
  } else $("#loginError").textContent = "Incorrect password";
};

$("#logoutButton").addEventListener("click", async () => {
  await fetch("/api/logout", { method: "POST" });
  isAdmin = false;
  $("#adminModal").hidden = true;
  showToast("Logged out");
});

$$(".tab").forEach(tab => tab.addEventListener("click", () => {
  $$(".tab").forEach(item => item.classList.toggle("active", item === tab));
  $$(".tab-panel").forEach(panel => panel.classList.remove("active"));
  $(`#${tab.dataset.tab}Panel`).classList.add("active");
}));

$("#fileInput").addEventListener("change", event => {
  $("#fileLabel").textContent = event.target.files[0]?.name || "Choose a file";
});

$("#uploadForm").addEventListener("submit", async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const file = $("#fileInput").files[0];
  if (!file) return showToast("Please choose a file");
  const formData = new FormData();
  formData.append("file", file);
  ["title", "subject", "year", "type", "description"].forEach(name => formData.append(name, form.elements[name].value));
  const submit = $(".primary-button", form);
  submit.disabled = true;
  submit.textContent = "Uploading...";
  const response = await fetch("/api/upload", { method: "POST", body: formData });
  submit.disabled = false;
  submit.textContent = "Upload material";
  if (!response.ok) {
    const result = await response.json();
    showToast(result.error || "Upload failed");
    return;
  }
  form.reset();
  $("#fileLabel").textContent = "Choose a file";
  showToast("Material uploaded successfully");
  await loadMaterials();
});

$("#subjectForm").addEventListener("submit", async event => {
  event.preventDefault();
  const name = new FormData(event.currentTarget).get("name");
  const response = await fetch("/api/subjects", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name }) });
  if (response.ok) {
    event.currentTarget.reset();
    showToast("Subject added");
    await loadMaterials();
  }
});

loadMaterials();
