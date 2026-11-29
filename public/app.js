const featuredTitles = ["Tor Mayay Pore", "Lal Tuktuk Bodhu", "Beiman Pakhi", "Dakat", "Ei To Bhalobasa"];
const CATEGORIES = ["Bangla", "Hindi", "Bhojpuri", "DJ Remix", "Baul/Folk", "Sad", "Gojol", "Film Song"];
const $ = (s) => document.querySelector(s);
let activeCategory = "";
let activeArtist = "";
let allSongs = [];
let currentPlayId = "";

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
function songUrl(song) { return `/song.html?id=${encodeURIComponent(song.id)}`; }
function isNew(song) {
  const t = new Date(song.createdAt).getTime();
  return !isNaN(t) && Date.now() - t < 7 * 24 * 3600 * 1000;
}
function rowHTML(song) {
  return `
    <article class="song-row">
      <a href="${songUrl(song)}">${song.artworkUrl
        ? `<img class="song-thumb" src="${escapeHTML(song.artworkUrl)}" alt="" loading="lazy">`
        : `<span class="song-thumb song-thumb-fallback">MMB</span>`}</a>
      <div class="song-info">
        <h3><a class="song-link" href="${songUrl(song)}">${escapeHTML(song.title)} (${escapeHTML(song.style || "DJ Remix")}) ${escapeHTML(song.artist || "DJ Mahasen")}</a>${isNew(song) ? `<span class="new-badge">NEW</span>` : ""}</h3>
        <p>${escapeHTML(song.category)} <b>· DJ Mahasen</b> · ↓ ${Number(song.downloads || 0)} Downloads</p>
      </div>
      <div class="song-actions">
        <button class="action-button play" data-play="${escapeHTML(song.id)}">${currentPlayId === song.id && !$("#pb-audio").paused ? "Ⅱ PAUSE" : "▶ PLAY"}</button>
        <a class="action-button" href="/api/download/${encodeURIComponent(song.id)}">↓ DOWNLOAD</a>
      </div>
    </article>`;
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
      ? `<a class="release-card release-link" href="${songUrl(s)}">${card}</a>`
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
  $("#song-list").innerHTML = songs.map(rowHTML).join("");
}
function renderJustOut(songs) {
  $("#justout-list").innerHTML = songs.length ? songs.map(song => `
    <div class="justout-row">
      <div class="justout-date">${escapeHTML(formatDate(song.createdAt))}</div>
      <div class="justout-line">New Added Song:- <a href="${songUrl(song)}">${escapeHTML(song.title)} (${escapeHTML(song.style || "DJ Remix")}) ${escapeHTML(song.artist || "DJ Mahasen")}</a><span class="badge">Mahasen Music Band Release</span></div>
    </div>`).join("") : `<div class="justout-row"><div class="justout-line">No songs added yet.</div></div>`;
}
function renderCategorySections(songs) {
  const wrap = $("#category-sections");
  const parts = [];
  for (const cat of CATEGORIES) {
    const inCat = songs.filter(s => s.category === cat).slice(0, 6);
    if (!inCat.length) continue;
    parts.push(`
      <section class="files-block">
        <h2 class="bar-title red-bar"><span class="bar-icon">♪</span> Latest ${escapeHTML(cat)} Songs</h2>
        <div class="song-list">${inCat.map(rowHTML).join("")}</div>
      </section>`);
  }
  wrap.innerHTML = parts.join("");
}
function renderAll(songs, unfiltered) {
  renderSongs(songs);
  renderJustOut(songs);
  $("#category-sections").style.display = unfiltered ? "" : "none";
  if (unfiltered) {
    renderFeatured(songs);
    renderArtists(songs);
    renderCategorySections(songs);
    const heroSong = songs.find(s => s.featured) || songs[0];
    if (heroSong && heroSong.artworkUrl) {
      const img = $("#hero-art");
      img.src = heroSong.artworkUrl;
      img.hidden = false;
    }
  }
}
async function loadSongs() {
  const q = $("#search-input").value.trim();
  const params = new URLSearchParams();
  if (q) params.set("q", q);
  if (activeCategory) params.set("category", activeCategory);
  const response = await fetch(`/api/songs?${params}`);
  let songs = await response.json();
  const unfiltered = !q && !activeCategory && !activeArtist;
  if (unfiltered) {
    try { localStorage.setItem("mmb-songs-v1", JSON.stringify(songs)); } catch (e) {}
  }
  if (activeArtist) songs = songs.filter(s => (s.artist || "DJ Mahasen") === activeArtist);
  allSongs = songs;
  renderAll(allSongs, unfiltered && !activeArtist);
}
function renderFromCache() {
  try {
    const raw = localStorage.getItem("mmb-songs-v1");
    if (!raw) return false;
    const songs = JSON.parse(raw);
    if (!Array.isArray(songs) || !songs.length) return false;
    allSongs = songs;
    renderAll(songs, true);
    return true;
  } catch (e) { return false; }
}
function showSkeleton() {
  const row = `<div class="skeleton-row"><span class="sk sk-thumb"></span><span class="sk-lines"><span class="sk sk-line"></span><span class="sk sk-line short"></span></span></div>`;
  $("#song-list").innerHTML = row + row + row;
  $("#result-count").textContent = "LOADING SONGS...";
}
/* Sticky player bar */
function syncPlayButtons() {
  const audio = $("#pb-audio");
  document.querySelectorAll("[data-play]").forEach(btn => {
    btn.textContent = (btn.dataset.play === currentPlayId && !audio.paused) ? "Ⅱ PAUSE" : "▶ PLAY";
  });
  $("#pb-toggle").textContent = audio.paused ? "▶" : "Ⅱ";
}
function playSong(song) {
  const audio = $("#pb-audio");
  if (currentPlayId === song.id) {
    if (audio.paused) audio.play().catch(() => {}); else audio.pause();
    syncPlayButtons();
    return;
  }
  currentPlayId = song.id;
  audio.src = song.audioUrl;
  $("#pb-thumb").src = song.artworkUrl || "";
  $("#pb-title").textContent = `${song.title} (${song.style || "DJ Remix"})`;
  $("#pb-artist").textContent = song.artist || "DJ Mahasen";
  $("#player-bar").hidden = false;
  document.body.classList.add("has-player");
  audio.play().catch(() => {});
  syncPlayButtons();
}
function fmtTime(sec) {
  if (!isFinite(sec) || sec < 0) sec = 0;
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}
function setupPlayer() {
  const audio = $("#pb-audio");
  audio.addEventListener("play", syncPlayButtons);
  audio.addEventListener("pause", syncPlayButtons);
  audio.addEventListener("ended", syncPlayButtons);
  audio.addEventListener("timeupdate", () => {
    $("#pb-time").textContent = `${fmtTime(audio.currentTime)} / ${fmtTime(audio.duration)}`;
    if (audio.duration) $("#pb-seek").value = Math.round(audio.currentTime / audio.duration * 1000);
  });
  audio.addEventListener("loadedmetadata", () => {
    $("#pb-time").textContent = `0:00 / ${fmtTime(audio.duration)}`;
  });
  $("#pb-seek").addEventListener("input", e => {
    if (audio.duration) audio.currentTime = e.target.value / 1000 * audio.duration;
  });
  $("#pb-toggle").addEventListener("click", () => {
    if (!currentPlayId) return;
    if (audio.paused) audio.play().catch(() => {}); else audio.pause();
  });
  $("#pb-close").addEventListener("click", () => {
    audio.pause();
    audio.removeAttribute("src");
    currentPlayId = "";
    $("#player-bar").hidden = true;
    document.body.classList.remove("has-player");
    syncPlayButtons();
  });
  document.addEventListener("click", e => {
    const btn = e.target.closest("[data-play]");
    if (!btn) return;
    const song = allSongs.find(s => s.id === btn.dataset.play);
    if (song) playSong(song);
  });
}
/* Top Release auto-slide */
function setupAutoSlide() {
  const strip = $("#featured-strip");
  if (!strip) return;
  let paused = false;
  strip.addEventListener("pointerenter", () => { paused = true; });
  strip.addEventListener("pointerleave", () => { paused = false; });
  strip.addEventListener("touchstart", () => { paused = true; }, { passive: true });
  setInterval(() => {
    if (paused || strip.scrollWidth <= strip.clientWidth) return;
    const nearEnd = strip.scrollLeft + strip.clientWidth >= strip.scrollWidth - 30;
    if (nearEnd) strip.scrollTo({ left: 0, behavior: "smooth" });
    else strip.scrollBy({ left: 216, behavior: "smooth" });
  }, 3500);
}
async function init() {
  const catParam = new URLSearchParams(location.search).get("category");
  if (catParam && CATEGORIES.includes(catParam)) activeCategory = catParam;
  renderCategories();
  $("#year").textContent = new Date().getFullYear();
  setupPlayer();
  setupAutoSlide();
  if (!activeCategory && !renderFromCache()) showSkeleton();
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
init().catch(() => { $("#empty-state").hidden = false; $("#empty-state").innerHTML = "<strong>Music library is temporarily unavailable.</strong>"; });
