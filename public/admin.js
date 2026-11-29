const $ = s => document.querySelector(s);
const loginCard = $("#login-card"), dashboard = $("#dashboard");
function message(el, text, ok = false) { el.textContent = text; el.className = `form-message${ok ? " success" : ""}`; }
async function api(url, options = {}) {
  const res = await fetch(url, options);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Request failed.");
  return data;
}
async function checkStatus() {
  const status = await api("/api/admin/status");
  loginCard.hidden = status.authenticated;
  dashboard.hidden = !status.authenticated;
  if (status.authenticated) { await loadCategories(); await loadAdminSongs(); }
}
async function loadCategories() {
  const cfg = await api("/api/config");
  $("#song-category").innerHTML = cfg.categories.map(c => `<option value="${c}">${c}</option>`).join("");
}
async function loadAdminSongs() {
  const songs = await api("/api/songs");
  $("#admin-song-list").innerHTML = songs.length ? songs.map(s => `
    <div class="admin-song"><div><strong>${escapeHTML(s.title)}</strong><small>${escapeHTML(s.category)} · ${s.featured ? "Featured" : "Standard"}</small></div>
    <button class="delete-button" data-delete="${escapeHTML(s.id)}">DELETE</button></div>`).join("") : "<p>No uploaded songs yet.</p>";
}
function escapeHTML(v="") { return String(v).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c])); }
$("#login-form").addEventListener("submit", async e => {
  e.preventDefault();
  message($("#login-message"), "Signing in...");
  try {
    await api("/api/admin/login", { method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({password:$("#admin-password").value}) });
    $("#admin-password").value = "";
    await checkStatus();
  } catch (err) { message($("#login-message"), err.message); }
});
async function postChunk(id, kind, blob, index) {
  const fd = new FormData();
  fd.append("chunk", blob, kind === "artwork" ? "artwork-file" : `part-${index}`);
  fd.append("id", id);
  fd.append("kind", kind);
  if (index !== undefined) fd.append("index", String(index));
  return api("/api/admin/songs/chunk", { method:"POST", body:fd });
}
$("#upload-form").addEventListener("submit", async e => {
  e.preventDefault();
  const form = e.currentTarget;
  const button = form.querySelector("button[type=submit]");
  button.disabled = true; button.textContent = "UPLOADING...";
  message($("#upload-message"), "Uploading your files. Please keep this page open.");
  try {
    const audioFile = $("#song-audio").files[0];
    const artFile = $("#song-artwork").files[0];
    if (!audioFile || !artFile) throw new Error("Choose both an MP3 file and artwork image.");
    const songId = crypto.randomUUID();
    message($("#upload-message"), "Uploading artwork...");
    await postChunk(songId, "artwork", artFile);
    const CHUNK = 3.5 * 1024 * 1024;
    const count = Math.ceil(audioFile.size / CHUNK);
    for (let i = 0; i < count; i++) {
      message($("#upload-message"), `Uploading audio... ${Math.round(i / count * 100)}%`);
      await postChunk(songId, "audio", audioFile.slice(i * CHUNK, (i + 1) * CHUNK), i);
    }
    message($("#upload-message"), "Saving the song on your website...");
    await api("/api/admin/songs/assemble", { method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({
      id: songId,
      title: $("#song-title").value,
      category: $("#song-category").value,
      style: $("#song-style").value,
      artist: $("#song-artist").value,
      featured: form.querySelector("input[name=featured]").checked,
      chunkCount: count
    }) });
    form.reset();
    $("#song-style").value = "DJ Remix"; $("#song-artist").value = "DJ Mahasen";
    message($("#upload-message"), "Song uploaded successfully. It is now available on your website.", true);
    await loadAdminSongs();
  } catch (err) { message($("#upload-message"), err.message); }
  finally { button.disabled = false; button.innerHTML = "UPLOAD SONG <span>↑</span>"; }
});
$("#admin-song-list").addEventListener("click", async e => {
  const btn = e.target.closest("[data-delete]");
  if (!btn) return;
  if (btn.dataset.armed !== "1") {
    btn.dataset.armed = "1";
    btn.textContent = "CONFIRM DELETE?";
    setTimeout(() => { if (btn.isConnected) { btn.dataset.armed = ""; btn.textContent = "DELETE"; } }, 4000);
    return;
  }
  btn.disabled = true;
  btn.textContent = "DELETING...";
  try { await api(`/api/admin/songs/${encodeURIComponent(btn.dataset.delete)}`, {method:"DELETE"}); await loadAdminSongs(); }
  catch (err) { btn.disabled = false; btn.dataset.armed = ""; btn.textContent = "DELETE FAILED - TAP TO RETRY"; }
});
$("#logout-button").addEventListener("click", async () => {
  await api("/api/admin/logout", {method:"POST"});
  dashboard.hidden = true; loginCard.hidden = false;
});
checkStatus().catch(() => message($("#login-message"), "Could not connect to the website server."));