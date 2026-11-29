const featuredTitles = ["Tor Mayay Pore", "Lal Tuktuk Bodhu", "Beiman Pakhi", "Dakat", "Pagol Naki", "Ei To Bhalobasa"];
const CATEGORIES = ["Bangla", "Hindi", "Bhojpuri", "DJ Remix", "Baul/Folk", "Sad", "Gojol", "Film Song"];
const $ = (s) => document.querySelector(s);
let activeCategory = "";
let activeArtist = "";
let allSongs = [];

function escapeHTML(value = "") {
  return String(value).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
}
function formatDate(iso) {
  const d = new Date(iso);
  if (isNaN(d)) return "";
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  return `${dd}-${mm}-${d.getFullYear()}`;
}
function coverMarkup(song, index) {
  return song && song.artworkUrl
    ? `<img src="${escapeHTML(song.artworkUrl)}" alt="${escapeHTML(song.title)} artwork" loading="lazy">`
    : `<span class="cover-placeholder">MMB</span><span class="cover-number">DJM / 0${index + 1}</span>`;
}
function renderFeatured(songs) {
  const chosen = [];
  for (const title of featuredTitles) {
    const match = songs.find(s => s.title.toLowerCase() === title.toLowerCase());
    chosen.push(match || { title, category: "Featured Release", style: "Coming soon", artworkUrl: "" });
  }
  const extra = songs.filter(s => s.featured && !chosen.some(c => c.id && c.id === s.id));
  const items = [...extra, ...chosen].slice(0, 8);
  $("#featured-strip").innerHTML = items.map((s, i) => {
    const card = `
      <div class="cover">${coverMarkup(s, i)}</div>
      <div class="release-meta"><h3>${escapeHTML(s.title)}</h3><span>${escapeHTML(s.category || "DJ Mahasen")}</span></div>`;
    return s.id
      ? `<a class="release-card release-link" href="/song.html?id=${encodeURIComponent(s.id)}">${card}</a>`
      : `<article class="release-card">${card}</article>`;
  }).join("");
}
function renderArtists(songs) {
  const artists = [...new Set(["DJ Mahasen", ...songs.map(s => s.artist).filter(Boolean)])];
  $("#artist-chips").innerHTML = artists.map(name =>
    `<button class="chip ${activeArtist === name ? "active" : ""}" data-artist="${escapeHTML(name)}">${escapeHTML(name)}</button>`).join("");
}
function renderCategories() {
  $("#category-pills").innerHTML = ["All Songs", ...CATEGORIES].map(cat => {
    const value = cat === "All Songs" ? "" : cat;
    return `<button class="chip ${activeCategory === value ? "active" : ""}" data-category="${escapeHTML(value)}">${escapeHTML(cat)}</button>`;
  }).join("");
}
function renderSongs(songs) {
  $("#result-count").textContent = `${songs.length} ${songs.length === 1 ? "TRACK" : "TRACKS"} FOUND`;
  $("#empty-state").hidden = songs.length > 0;
  $("#song-list").innerHTML = songs.map(song => `
    <article class="song-row">
      <a href="/song.html?id=${encodeURIComponent(song.id)}">${song.artworkUrl
        ? `<img class="song-thumb" src="${escapeHTML(song.artworkUrl)}" alt="" loading="lazy">`
        : `<span class="song-thumb song-thumb-fallback">MMB</span>`}</a>
      <div class="song-info">
        <h3><a class="song-link" href="/song.html?id=${encodeURIComponent(song.id)}">${escapeHTML(song.title)} (${escapeHTML(song.style || "DJ Remix")}) ${escapeHTML(song.artist || "DJ Mahasen")}</a></h3>
        <p>${escapeHTML(song.category)} <b>· DJ Mahasen</b></p>
      </div>
      <div class="song-actions">
        <button class="action-button play" data-play="${escapeHTML(song.id)}">▶ PLAY</button>
        <a class="action-button" href="/api/download/${encodeURIComponent(song.id)}">↓ DOWNLOAD</a>
      </div>
      <audio id="audio-${escapeHTML(song.id)}" preload="none" src="${escapeHTML(song.audioUrl)}"></audio>
    </article>`).join("");
}
function renderJustOut(songs) {
  $("#justout-list").innerHTML = songs.length ? songs.map(song => `
    <div class="justout-row">
      <div class="justout-date">${escapeHTML(formatDate(song.createdAt))}</div>
      <div class="justout-line">New Added Song:- <a href="/song.html?id=${encodeURIComponent(song.id)}">${escapeHTML(song.title)} (${escapeHTML(song.style || "DJ Remix")}) ${escapeHTML(song.artist || "DJ Mahasen")}</a><span class="badge">Mahasen Music Band Release</span></div>
    </div>`).join("") : `<div class="justout-row"><div class="justout-line">No songs added yet.</div></div>`;
}
async function loadSongs() {
  const q = $("#search-input").value.trim();
  const params = new URLSearchParams();
  if (q) params.set("q", q);
  if (activeCategory) params.set("category", activeCategory);
  const response = await fetch(`/api/songs?${params}`);
  let songs = await response.json();
  if (activeArtist) songs = songs.filter(s => (s.artist || "DJ Mahasen") === activeArtist);
  allSongs = songs;
  renderSongs(allSongs);
  renderJustOut(allSongs);
  if (!q && !activeCategory && !activeArtist) {
    renderFeatured(allSongs);
    renderArtists(allSongs);
  }
}
async function init() {
  const catParam = new URLSearchParams(location.search).get("category");
  if (catParam && CATEGORIES.includes(catParam)) activeCategory = catParam;
  renderCategories();
  $("#year").textContent = new Date().getFullYear();
  await loadSongs();
}
$("#search-form").addEventListener("submit", e => { e.preventDefault(); loadSongs(); });
$("#category-pills").addEventListener("click", e => {
  const btn = e.target.closest("[data-category]");
  if (!btn) return;
  activeCategory = btn.dataset.category;
  renderCategories();
  loadSongs();
});
$("#artist-chips").addEventListener("click", e => {
  const btn = e.target.closest("[data-artist]");
  if (!btn) return;
  activeArtist = activeArtist === btn.dataset.artist ? "" : btn.dataset.artist;
  renderArtists(allSongs);
  loadSongs();
});
$("#song-list").addEventListener("click", e => {
  const btn = e.target.closest("[data-play]");
  if (!btn) return;
  const audio = document.getElementById(`audio-${btn.dataset.play}`);
  if (!audio) return;
  document.querySelectorAll(".song-row audio").forEach(a => { if (a !== audio) { a.pause(); a.currentTime = 0; } });
  if (audio.paused) {
    audio.play().then(() => { btn.textContent = "Ⅱ PAUSE"; }).catch(() => { btn.textContent = "▶ PLAY"; });
  } else { audio.pause(); btn.textContent = "▶ PLAY"; }
  audio.onended = () => { btn.textContent = "▶ PLAY"; };
  audio.onpause = () => { btn.textContent = "▶ PLAY"; };
});
init().catch(() => { $("#empty-state").hidden = false; $("#empty-state").innerHTML = "<strong>Music library is temporarily unavailable.</strong>"; });
