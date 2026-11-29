const featuredTitles = ["Tor Mayay Pore", "Lal Tuktuk Bodhu", "Beiman Pakhi", "Dakat", "Pagol Naki", "Ei To Bhalobasa"];
const $ = (s) => document.querySelector(s);
let activeCategory = "";
let allSongs = [];

function escapeHTML(value = "") {
  return String(value).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
}
function coverMarkup(song, index) {
  return song?.artworkUrl
    ? `<img src="${escapeHTML(song.artworkUrl)}" alt="${escapeHTML(song.title)} artwork" loading="lazy">`
    : `<span class="cover-placeholder">MMB</span><span class="cover-number">DJM / 0${index + 1}</span>`;
}
function renderFeatured(songs) {
  const chosen = [];
  for (const title of featuredTitles) {
    const match = songs.find(s => s.title.toLowerCase() === title.toLowerCase());
    chosen.push(match || { title, category: "FEATURED RELEASE", style: "Coming soon", artworkUrl: "" });
  }
  const extra = songs.filter(s => s.featured && !chosen.some(c => c.id && c.id === s.id)).slice(0, 6);
  const items = [...chosen, ...extra].slice(0, 6);
  $("#featured-grid").innerHTML = items.map((s, i) => `
    <article class="release-card">
      <div class="cover">${coverMarkup(s, i)}</div>
      <div class="release-meta"><h3>${escapeHTML(s.title)}</h3><span>${escapeHTML(s.category || "DJ MAHASEN")}</span></div>
    </article>`).join("");
}
function renderCategories(categories) {
  $("#category-pills").innerHTML = ["All Songs", ...categories].map(cat => {
    const value = cat === "All Songs" ? "" : cat;
    return `<button class="category-pill ${activeCategory === value ? "active" : ""}" data-category="${escapeHTML(value)}">${escapeHTML(cat)}</button>`;
  }).join("");
}
function renderSongs(songs) {
  $("#result-count").textContent = `${songs.length} ${songs.length === 1 ? "TRACK" : "TRACKS"} FOUND`;
  $("#empty-state").hidden = songs.length > 0;
  $("#song-list").innerHTML = songs.map(song => `
    <article class="song-row">
      <img class="song-thumb" src="${escapeHTML(song.artworkUrl)}" alt="" loading="lazy">
      <div class="song-info">
        <h3>${escapeHTML(song.title)}</h3>
        <p>${escapeHTML(song.style || "DJ Remix")} <b>— ${escapeHTML(song.artist || "DJ Mahasen")}</b> <span> · ${escapeHTML(song.category)}</span></p>
      </div>
      <div class="song-actions">
        <button class="action-button play" data-play="${escapeHTML(song.id)}">▶ PLAY</button>
        <a class="action-button" href="/api/download/${encodeURIComponent(song.id)}">↓ DOWNLOAD</a>
      </div>
      <audio id="audio-${escapeHTML(song.id)}" preload="none" src="${escapeHTML(song.audioUrl)}"></audio>
    </article>`).join("");
}
async function loadSongs() {
  const q = $("#search-input").value.trim();
  const params = new URLSearchParams();
  if (q) params.set("q", q);
  if (activeCategory) params.set("category", activeCategory);
  const response = await fetch(`/api/songs?${params}`);
  allSongs = await response.json();
  renderSongs(allSongs);
  if (!q && !activeCategory) renderFeatured(allSongs);
}
async function init() {
  const cfg = await fetch("/api/config").then(r => r.json());
  renderCategories(cfg.categories);
  $("#year").textContent = new Date().getFullYear();
  await loadSongs();
}
$("#search-form").addEventListener("submit", e => { e.preventDefault(); loadSongs(); });
$("#category-pills").addEventListener("click", e => {
  const btn = e.target.closest("[data-category]");
  if (!btn) return;
  activeCategory = btn.dataset.category;
  renderCategories(["Bangla","Hindi","Bhojpuri","DJ Remix","Baul/Folk","Sad","Gojol","Film Song"]);
  loadSongs();
});
$("#song-list").addEventListener("click", e => {
  const btn = e.target.closest("[data-play]");
  if (!btn) return;
  const audio = document.getElementById(`audio-${btn.dataset.play}`);
  document.querySelectorAll(".song-row audio").forEach(a => { if (a !== audio) { a.pause(); a.currentTime = 0; } });
  if (audio.paused) {
    audio.play().then(() => { btn.textContent = "Ⅱ PAUSE"; }).catch(() => { btn.textContent = "▶ PLAY"; });
  } else { audio.pause(); btn.textContent = "▶ PLAY"; }
  audio.onended = () => { btn.textContent = "▶ PLAY"; };
  audio.onpause = () => { btn.textContent = "▶ PLAY"; };
});
init().catch(() => { $("#empty-state").hidden = false; $("#empty-state").innerHTML = "<strong>Music library is temporarily unavailable.</strong>"; });