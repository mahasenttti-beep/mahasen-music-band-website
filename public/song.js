const $ = (s) => document.querySelector(s);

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
function detailRow(label, value) {
  return `<div class="detail-row"><span>${escapeHTML(label)}</span><strong>${escapeHTML(value || "-")}</strong></div>`;
}
async function init() {
  $("#year").textContent = new Date().getFullYear();
  const id = new URLSearchParams(location.search).get("id");
  const songs = await fetch("/api/songs").then(r => r.json()).catch(() => []);
  const song = songs.find(s => s.id === id);
  if (!song) {
    $("#song-heading").textContent = "Song Not Found";
    $("#song-error").hidden = false;
    return;
  }
  const artist = song.artist || "DJ Mahasen";
  const style = song.style || "DJ Remix";
  document.title = `${song.title} Mp3 Song - ${artist} | Mahasen Music Band`;
  const metaDesc = document.querySelector('meta[name="description"]');
  if (metaDesc) metaDesc.setAttribute("content", `Download ${song.title} (${style}) by ${artist} in Mp3. Play online and download free from Mahasen Music Band.`);
  const ensureMeta = (attr, name, val) => {
    if (!val) return;
    let el = document.querySelector(`meta[${attr}="${name}"]`);
    if (!el) { el = document.createElement("meta"); el.setAttribute(attr, name); document.head.appendChild(el); }
    el.setAttribute("content", val);
  };
  ensureMeta("property", "og:type", "music.song");
  ensureMeta("property", "og:title", `${song.title} Mp3 Song - ${artist} | Mahasen Music Band`);
  ensureMeta("property", "og:description", `Download ${song.title} (${style}) by ${artist} in Mp3. Play online and download free from Mahasen Music Band.`);
  ensureMeta("property", "og:image", song.artworkUrl || "");
  ensureMeta("property", "og:url", location.href);
  ensureMeta("name", "twitter:card", "summary_large_image");
  ensureMeta("name", "twitter:title", `${song.title} Mp3 Song - ${artist}`);
  ensureMeta("name", "twitter:image", song.artworkUrl || "");

  $("#breadcrumb").innerHTML = `<a href="/">Home</a> / <a href="/?category=${encodeURIComponent(song.category)}">${escapeHTML(song.category)} Songs</a> / ${escapeHTML(song.title)} Mp3`;
  $("#song-heading").textContent = `${song.title} Song - ${artist}`.toUpperCase();
  if (song.artworkUrl) $("#song-glow").style.backgroundImage = `url("${song.artworkUrl}")`;
  $("#song-artwork").src = song.artworkUrl || "";
  $("#song-artwork").alt = `${song.title} artwork`;
  $("#song-details").innerHTML =
    detailRow("Song Name", song.title) +
    detailRow("Artist", artist) +
    detailRow("Category", song.category) +
    detailRow("Style", style) +
    detailRow("Release Date", formatDate(song.createdAt)) +
    detailRow("Downloads", String(song.downloads || 0));
  $("#song-description").textContent = `Download ${song.title} Mp3 in high quality, a ${style.toLowerCase()} track by ${artist} from the ${song.category} collection of Mahasen Music Band. Play it online here or download the MP3 free and enjoy the beat anywhere.`;
  $("#player-heading").textContent = `${song.title} Mp3 Song Download`;
  $("#song-player").src = song.audioUrl;
  $("#song-download").href = `/api/download/${encodeURIComponent(song.id)}`;

  const pageUrl = encodeURIComponent(location.href);
  const shareText = encodeURIComponent(`${song.title} (${style}) - ${artist} | Mahasen Music Band`);
  $("#share-whatsapp").href = `https://wa.me/?text=${shareText}%20${pageUrl}`;
  $("#share-telegram").href = `https://t.me/share/url?url=${pageUrl}&text=${shareText}`;
  $("#share-twitter").href = `https://twitter.com/intent/tweet?text=${shareText}&url=${pageUrl}`;
  $("#share-facebook").href = `https://www.facebook.com/sharer/sharer.php?u=${pageUrl}`;
  $("#song-content").hidden = false;

  const related = songs.filter(s => s.id !== song.id && s.category === song.category);
  const others = songs.filter(s => s.id !== song.id && s.category !== song.category);
  const list = [...related, ...others].slice(0, 8);
  if (list.length) {
    $("#related-heading").textContent = `More Songs From ${song.category}`;
    $("#related-list").innerHTML = list.map(s => `
      <article class="song-row">
        <a href="/song.html?id=${encodeURIComponent(s.id)}">${s.artworkUrl
          ? `<img class="song-thumb" src="${escapeHTML(s.artworkUrl)}" alt="" loading="lazy">`
          : `<span class="song-thumb song-thumb-fallback">MMB</span>`}</a>
        <div class="song-info">
          <h3><a class="song-link" href="/song.html?id=${encodeURIComponent(s.id)}">${escapeHTML(s.title)}</a></h3>
          <p>${escapeHTML(s.style || "DJ Remix")} <b>· ${escapeHTML(s.artist || "DJ Mahasen")}</b> · ↓ ${Number(s.downloads || 0)} Downloads</p>
        </div>
        <div class="song-actions">
          <a class="action-button" href="/api/download/${encodeURIComponent(s.id)}">↓ DOWNLOAD</a>
        </div>
      </article>`).join("");
    $("#related-block").hidden = false;
  }
}
init().catch(() => { $("#song-error").hidden = false; });
