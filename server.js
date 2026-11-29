"use strict";

const express = require("express");
const session = require("express-session");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const multer = require("multer");
const path = require("path");
const crypto = require("crypto");
const { v2: cloudinary } = require("cloudinary");

const app = express();
const PORT = Number(process.env.PORT || 3000);
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "";
const SESSION_SECRET = process.env.SESSION_SECRET || "";
const CLOUDINARY_CLOUD_NAME = process.env.CLOUDINARY_CLOUD_NAME || "";
const CLOUDINARY_API_KEY = process.env.CLOUDINARY_API_KEY || "";
const CLOUDINARY_API_SECRET = process.env.CLOUDINARY_API_SECRET || "";

if (!ADMIN_PASSWORD || !SESSION_SECRET) {
  console.error("Set ADMIN_PASSWORD and SESSION_SECRET environment variables before starting.");
  process.exit(1);
}
if (!CLOUDINARY_CLOUD_NAME || !CLOUDINARY_API_KEY || !CLOUDINARY_API_SECRET) {
  console.error("Set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY and CLOUDINARY_API_SECRET environment variables before starting.");
  process.exit(1);
}

cloudinary.config({
  cloud_name: CLOUDINARY_CLOUD_NAME,
  api_key: CLOUDINARY_API_KEY,
  api_secret: CLOUDINARY_API_SECRET,
  secure: true
});

const categories = ["Bangla", "Hindi", "Bhojpuri", "DJ Remix", "Baul/Folk", "Sad", "Gojol", "Film Song"];
const featuredTitles = ["Tor Mayay Pore", "Lal Tuktuk Bodhu", "Beiman Pakhi", "Dakat", "Ei To Bhalobasa"];

// Song metadata lives as one raw JSON asset per song on Cloudinary
// (public_id: mmb-meta/<id>), audio as a video-type asset (mmb-audio/<id>)
// and artwork as an image asset (mmb-art/<id>). Nothing is stored on local disk.
const META_PREFIX = "mmb-meta/";
let songsCache = { at: 0, songs: null };

async function fetchSongMeta(publicId) {
  const url = cloudinary.url(publicId, { resource_type: "raw", type: "upload", secure: true });
  // Cache-bust: Cloudinary's CDN serves stale copies of overwritten raw JSON
  // (e.g. after a download-count update) unless the URL changes. The SDK URL
  // already carries a "?_a=" query, so the buster must join with "&".
  const buster = `${url.includes("?") ? "&" : "?"}v=${Date.now()}`;
  const res = await fetch(url + buster, { cache: "no-store" });
  if (!res.ok) return null;
  return res.json();
}

async function readSongs() {
  if (songsCache.songs && Date.now() - songsCache.at < 30000) return songsCache.songs;
  try {
    const listing = await cloudinary.api.resources({
      resource_type: "raw",
      type: "upload",
      prefix: META_PREFIX,
      max_results: 500
    });
    const metas = await Promise.all((listing.resources || []).map(async r => {
      const meta = await fetchSongMeta(r.public_id);
      if (meta) meta._metaPublicId = r.public_id;
      return meta;
    }));
    const songs = metas.filter(Boolean);
    songsCache = { at: Date.now(), songs };
    return songs;
  } catch (e) {
    console.error("readSongs failed:", e.message);
    return songsCache.songs || [];
  }
}

function uploadBuffer(buffer, options) {
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(options, (err, result) => {
      if (err) reject(err); else resolve(result);
    });
    stream.end(buffer);
  });
}

async function writeSongMeta(song) {
  const body = Buffer.from(JSON.stringify(song), "utf8");
  await uploadBuffer(body, {
    resource_type: "raw",
    public_id: META_PREFIX + song.id,
    overwrite: true,
    format: "json"
  });
  songsCache = { at: 0, songs: null };
}

const ADMIN_COOKIE = "mmb_admin";
const ADMIN_TOKEN_TTL_MS = 8 * 60 * 60 * 1000;
function signAdminPayload(payload) {
  return crypto.createHmac("sha256", SESSION_SECRET).update(payload).digest("base64url");
}
function makeAdminToken() {
  const payload = Buffer.from(JSON.stringify({ exp: Date.now() + ADMIN_TOKEN_TTL_MS })).toString("base64url");
  return `${payload}.${signAdminPayload(payload)}`;
}
function parseCookies(req) {
  const out = {};
  const raw = req.headers.cookie || "";
  for (const part of raw.split(";")) {
    const i = part.indexOf("=");
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}
function isAdmin(req) {
  const token = parseCookies(req)[ADMIN_COOKIE];
  if (!token) return false;
  const dot = token.lastIndexOf(".");
  if (dot < 1) return false;
  const payload = token.slice(0, dot), sig = token.slice(dot + 1);
  const expected = signAdminPayload(payload);
  const a = Buffer.from(sig), b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    return typeof data.exp === "number" && data.exp > Date.now();
  } catch { return false; }
}

app.disable("x-powered-by");
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", "data:", "https://res.cloudinary.com"],
      mediaSrc: ["'self'", "https://res.cloudinary.com"],
      connectSrc: ["'self'", "https://api.cloudinary.com"],
      objectSrc: ["'none'"],
      upgradeInsecureRequests: []
    }
  }
}));
app.use(express.json({ limit: "100kb" }));
app.use(express.static(path.join(__dirname, "public")));

const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: "draft-7", legacyHeaders: false });
const allowedAudio = new Set(["audio/mpeg", "audio/mp3", "application/octet-stream"]);
const allowedImages = new Set(["image/jpeg", "image/png", "image/webp"]);
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 30 * 1024 * 1024, files: 2 },
  fileFilter: (req, file, cb) => {
    const ok = file.fieldname === "audio"
      ? (allowedAudio.has(file.mimetype) && /\.mp3$/i.test(file.originalname))
      : (file.fieldname === "artwork" && allowedImages.has(file.mimetype) && /\.(jpe?g|png|webp)$/i.test(file.originalname));
    cb(ok ? null : new Error("Upload an MP3 audio file and a JPG, PNG or WEBP artwork image."), ok);
  }
});

app.get("/api/config", (req, res) => res.json({ categories, featuredTitles }));
app.get("/api/songs", async (req, res) => {
  const q = String(req.query.q || "").trim().toLowerCase();
  const category = String(req.query.category || "").trim();
  let songs = await readSongs();
  if (q) songs = songs.filter(s => `${s.title} ${s.artist || ""} ${s.category || ""} ${s.style || ""}`.toLowerCase().includes(q));
  if (category && categories.includes(category)) songs = songs.filter(s => s.category === category);
  songs.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  res.json(songs.map(({ id, title, artist, category, style, artworkUrl, audioUrl, featured, createdAt, downloads }) =>
    ({ id, title, artist, category, style, artworkUrl, audioUrl, featured, createdAt, downloads: downloads || 0 })));
});
app.get("/api/download/:id", async (req, res) => {
  const songs = await readSongs();
  const song = songs.find(s => s.id === req.params.id);
  if (!song || !song.audioPublicId) return res.status(404).send("Song not found");
  try {
    song.downloads = (song.downloads || 0) + 1;
    await writeSongMeta(song);
  } catch (e) { console.error("download count failed:", e.message); }
  const safeTitle = song.title.replace(/[^\w\s-]/g, "").trim().replace(/\s+/g, "-") || "DJ-Mahasen-Track";
  const url = cloudinary.url(song.audioPublicId, {
    resource_type: "video",
    type: "upload",
    secure: true,
    flags: `attachment:${safeTitle}-DJ-Mahasen`
  });
  res.redirect(url);
});

app.post("/api/admin/login", loginLimiter, (req, res) => {
  const supplied = String(req.body.password || "");
  const a = Buffer.from(supplied);
  const b = Buffer.from(ADMIN_PASSWORD);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return res.status(401).json({ error: "Incorrect password." });
  res.cookie(ADMIN_COOKIE, makeAdminToken(), {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
    maxAge: ADMIN_TOKEN_TTL_MS,
    path: "/"
  });
  res.json({ ok: true });
});
app.post("/api/admin/logout", (req, res) => { res.clearCookie(ADMIN_COOKIE, { path: "/" }); res.json({ ok: true }); });
app.get("/api/admin/status", (req, res) => res.json({ authenticated: isAdmin(req) }));

app.post("/api/admin/sign-upload", (req, res) => {
  if (!isAdmin(req)) return res.status(401).json({ error: "Please sign in again." });
  const resourceType = req.body && req.body.resourceType === "image" ? "image" : "video";
  const id = /^[0-9a-f-]{36}$/i.test(String((req.body && req.body.id) || "")) ? String(req.body.id) : crypto.randomUUID();
  const publicId = `${resourceType === "image" ? "mmb-art" : "mmb-audio"}/${id}`;
  const timestamp = Math.floor(Date.now() / 1000);
  const signature = cloudinary.utils.api_sign_request(
    { public_id: publicId, timestamp, overwrite: "true" },
    CLOUDINARY_API_SECRET
  );
  res.json({ id, publicId, timestamp, signature, apiKey: CLOUDINARY_API_KEY, cloudName: CLOUDINARY_CLOUD_NAME, resourceType });
});

app.post("/api/admin/songs/direct", async (req, res) => {
  if (!isAdmin(req)) return res.status(401).json({ error: "Please sign in again." });
  const body = req.body || {};
  const id = String(body.id || "");
  try {
    const title = String(body.title || "").trim();
    const category = String(body.category || "");
    const style = String(body.style || "DJ Remix").trim();
    const artist = String(body.artist || "DJ Mahasen").trim();
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw new Error("Invalid upload id.");
    if (!title || title.length > 120) throw new Error("Enter a song title (maximum 120 characters).");
    if (!categories.includes(category)) throw new Error("Choose a valid category.");
    if (String(body.audioPublicId) !== `mmb-audio/${id}` || String(body.artworkPublicId) !== `mmb-art/${id}`) throw new Error("Upload references do not match.");
    if (!/^https:\/\/res\.cloudinary\.com\//.test(String(body.audioUrl)) || !/^https:\/\/res\.cloudinary\.com\//.test(String(body.artworkUrl))) throw new Error("Upload did not finish. Please try again.");
    const song = {
      id,
      title, category, style: style.slice(0, 80), artist: artist.slice(0, 80),
      audioPublicId: String(body.audioPublicId),
      artworkPublicId: String(body.artworkPublicId),
      audioUrl: String(body.audioUrl),
      artworkUrl: String(body.artworkUrl),
      featured: body.featured === true || body.featured === "on",
      createdAt: new Date().toISOString()
    };
    await writeSongMeta(song);
    res.status(201).json({ ok: true, song });
  } catch (e) {
    await cloudinary.uploader.destroy(`mmb-audio/${id}`, { resource_type: "video" }).catch(() => {});
    await cloudinary.uploader.destroy(`mmb-art/${id}`, { resource_type: "image" }).catch(() => {});
    res.status(400).json({ error: e.message || "Upload failed." });
  }
});

const chunkUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 4 * 1024 * 1024, files: 1 } });
const CHUNK_PREFIX = "mmb-chunks/";

app.post("/api/admin/songs/chunk", (req, res) => {
  if (!isAdmin(req)) return res.status(401).json({ error: "Please sign in again." });
  chunkUpload.single("chunk")(req, res, async err => {
    if (err) return res.status(400).json({ error: err.message || "Chunk upload failed." });
    try {
      const id = String(req.body.id || "");
      const kind = String(req.body.kind || "");
      if (!/^[0-9a-f-]{36}$/i.test(id)) throw new Error("Invalid upload id.");
      if (!req.file) throw new Error("Missing file chunk.");
      if (kind === "artwork") {
        const art = await uploadBuffer(req.file.buffer, { resource_type: "image", public_id: `mmb-art/${id}`, overwrite: true });
        return res.json({ ok: true, artworkUrl: art.secure_url });
      }
      if (kind !== "audio") throw new Error("Invalid chunk kind.");
      const index = parseInt(req.body.index || "-1", 10);
      if (!(index >= 0 && index < 100)) throw new Error("Invalid chunk index.");
      await uploadBuffer(req.file.buffer, { resource_type: "raw", public_id: `${CHUNK_PREFIX}${id}/${index}`, overwrite: true });
      res.json({ ok: true });
    } catch (e) { res.status(400).json({ error: e.message || "Chunk upload failed." }); }
  });
});

app.post("/api/admin/songs/assemble", async (req, res) => {
  if (!isAdmin(req)) return res.status(401).json({ error: "Please sign in again." });
  const body = req.body || {};
  const id = String(body.id || "");
  try {
    const title = String(body.title || "").trim();
    const category = String(body.category || "");
    const style = String(body.style || "DJ Remix").trim();
    const artist = String(body.artist || "DJ Mahasen").trim();
    const count = parseInt(body.chunkCount || "0", 10);
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw new Error("Invalid upload id.");
    if (!title || title.length > 120) throw new Error("Enter a song title (maximum 120 characters).");
    if (!categories.includes(category)) throw new Error("Choose a valid category.");
    if (!(count >= 1 && count <= 100)) throw new Error("Invalid upload session.");
    const parts = [];
    for (let i = 0; i < count; i++) {
      const partUrl = cloudinary.url(`${CHUNK_PREFIX}${id}/${i}`, { resource_type: "raw", type: "upload", secure: true });
      const r = await fetch(partUrl);
      if (!r.ok) throw new Error(`Audio part ${i + 1} is missing. Please upload again.`);
      parts.push(Buffer.from(await r.arrayBuffer()));
    }
    const audio = await uploadBuffer(Buffer.concat(parts), { resource_type: "video", public_id: `mmb-audio/${id}`, overwrite: true });
    const song = {
      id,
      title, category, style: style.slice(0, 80), artist: artist.slice(0, 80),
      audioPublicId: audio.public_id,
      artworkPublicId: `mmb-art/${id}`,
      audioUrl: audio.secure_url,
      artworkUrl: cloudinary.url(`mmb-art/${id}`, { resource_type: "image", type: "upload", secure: true }),
      featured: body.featured === true || body.featured === "on",
      createdAt: new Date().toISOString()
    };
    await writeSongMeta(song);
    const names = Array.from({ length: count }, (_, i) => `${CHUNK_PREFIX}${id}/${i}`);
    await cloudinary.api.delete_resources(names, { resource_type: "raw", type: "upload" }).catch(() => {});
    res.status(201).json({ ok: true, song });
  } catch (e) {
    res.status(400).json({ error: e.message || "Upload failed." });
  }
});

app.post("/api/admin/songs", (req, res, next) => {
  if (!isAdmin(req)) return res.status(401).json({ error: "Please sign in again." });
  upload.fields([{ name: "audio", maxCount: 1 }, { name: "artwork", maxCount: 1 }])(req, res, async err => {
    if (err) return res.status(400).json({ error: err.message || "Upload failed." });
    const id = crypto.randomUUID();
    try {
      const title = String(req.body.title || "").trim();
      const category = String(req.body.category || "");
      const style = String(req.body.style || "DJ Remix").trim();
      const artist = String(req.body.artist || "DJ Mahasen").trim();
      if (!title || title.length > 120) throw new Error("Enter a song title (maximum 120 characters).");
      if (!categories.includes(category)) throw new Error("Choose a valid category.");
      if (!req.files?.audio?.[0] || !req.files?.artwork?.[0]) throw new Error("Choose both an MP3 file and artwork image.");

      const audio = await uploadBuffer(req.files.audio[0].buffer, {
        resource_type: "video",
        public_id: `mmb-audio/${id}`,
        overwrite: true
      });
      const art = await uploadBuffer(req.files.artwork[0].buffer, {
        resource_type: "image",
        public_id: `mmb-art/${id}`,
        overwrite: true
      });
      const song = {
        id,
        title, category, style: style.slice(0, 80), artist: artist.slice(0, 80),
        audioPublicId: audio.public_id,
        artworkPublicId: art.public_id,
        audioUrl: audio.secure_url,
        artworkUrl: art.secure_url,
        featured: req.body.featured === "on",
        createdAt: new Date().toISOString()
      };
      await writeSongMeta(song);
      res.status(201).json({ ok: true, song });
    } catch (e) {
      await cloudinary.uploader.destroy(`mmb-audio/${id}`, { resource_type: "video" }).catch(() => {});
      await cloudinary.uploader.destroy(`mmb-art/${id}`, { resource_type: "image" }).catch(() => {});
      res.status(400).json({ error: e.message || "Upload failed." });
    }
  });
});

app.delete("/api/admin/songs/:id", async (req, res) => {
  if (!isAdmin(req)) return res.status(401).json({ error: "Please sign in again." });
  const songs = await readSongs();
  const song = songs.find(s => s.id === req.params.id);
  if (!song) return res.status(404).json({ error: "Song not found." });
  await cloudinary.uploader.destroy(song.audioPublicId || `mmb-audio/${song.id}`, { resource_type: "video" }).catch(() => {});
  await cloudinary.uploader.destroy(song.artworkPublicId || `mmb-art/${song.id}`, { resource_type: "image" }).catch(() => {});
  // Raw JSON assets are stored under a public_id that can carry the ".json"
  // suffix — delete by the exact listed id plus both plain variants.
  const metaIds = [...new Set([song._metaPublicId, META_PREFIX + song.id, META_PREFIX + song.id + ".json"].filter(Boolean))];
  await cloudinary.api.delete_resources(metaIds, { resource_type: "raw", type: "upload" }).catch(() => {});
  songsCache = { at: 0, songs: null };
  res.json({ ok: true });
});

app.get("/sitemap.xml", async (req, res) => {
  const base = "https://mahasen-music-band-website.vercel.app";
  let urls = ["/", "/about.html", "/privacy.html", "/dmca.html"];
  try {
    const songs = await readSongs();
    urls = urls.concat(songs.map(s => `/song.html?id=${s.id}`));
  } catch (e) { /* serve the base urls only */ }
  const body = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
    urls.map(u => `<url><loc>${base}${u}</loc></url>`).join("\n") + "\n</urlset>";
  res.type("application/xml").send(body);
});
app.get("/admin", (req, res) => res.sendFile(path.join(__dirname, "public", "admin.html")));
app.get("*", (req, res) => res.sendFile(path.join(__dirname, "public", "index.html")));

app.use((err, req, res, next) => {
  console.error(err);
  if (res.headersSent) return next(err);
  res.status(500).json({ error: "Something went wrong. Please try again." });
});

if (require.main === module) {
  app.listen(PORT, () => console.log(`Mahasen Music Band running on port ${PORT}`));
}

module.exports = app;
