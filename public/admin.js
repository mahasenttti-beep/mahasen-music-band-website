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
async function uploadDirect(file, resourceType, id) {
  const sign = await api("/api/admin/sign-upload", { method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({ resourceType, id }) });
  const fd = new FormData();
  fd.append("file", file);
  fd.append("api_key", sign.apiKey);
  fd.append("timestamp", String(sign.timestamp));
  fd.append("signature", sign.signature);
  fd.append("public_id", sign.publicId);
  fd.append("overwrite", "true");
  const res = await fetch(`https://api.cloudinary.com/v1_1/${sign.cloudName}/${sign.resourceType}/upload`, { method:"POST", body:fd });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data.error && data.error.message) || "File upload failed. Please try again.");
  return { id: sign.id, publicId: data.public_id, url: data.secure_url };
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
    const audio = await uploadDirect(audioFile, "video", songId);
    const art = await uploadDirect(artFile, "image", songId);
    await api("/api/admin/songs/direct", { method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({
      id: songId,
      title: $("#song-title").value,
      category: $("#song-category").value,
      style: $("#song-style").value,
      artist: $("#song-artist").value,
      featured: form.querySelector("input[name=featured]").checked,
      audioPublicId: audio.publicId, audioUrl: audio.url,
      artworkPublicId: art.publicId, artworkUrl: art.url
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
  if (!btn || !confirm("Permanently delete this song and its uploaded files?")) return;
  try { await api(`/api/admin/songs/${encodeURIComponent(btn.dataset.delete)}`, {method:"DELETE"}); await loadAdminSongs(); }
  catch (err) { alert(err.message); }
});
$("#logout-button").addEventListener("click", async () => {
  await api("/api/admin/logout", {method:"POST"});
  dashboard.hidden = true; loginCard.hidden = false;
});
checkStatus().catch(() => message($("#login-message"), "Could not connect to the website server."));