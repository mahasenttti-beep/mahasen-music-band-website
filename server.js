"use strict";

const express = require("express");
const session = require("express-session");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const multer = require("multer");
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");

const app = express();
const PORT = Number(process.env.PORT || 3000);
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, "data");
const UPLOAD_DIR = process.env.UPLOAD_DIR || path.join(__dirname, "uploads");
const AUDIO_DIR = path.join(UPLOAD_DIR, "audio");
const ART_DIR = path.join(UPLOAD_DIR, "artwork");
const DB_FILE = path.join(DATA_DIR, "songs.json");
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;
const SESSION_SECRET = process.env.SESSION_SECRET;

for (const dir of [DATA_DIR, AUDIO_DIR, ART_DIR]) fs.mkdirSync(dir, { recursive: true });
if (!ADMIN_PASSWORD || !SESSION_SECRET) {
  console.error("Set ADMIN_PASSWORD and SESSION_SECRET environment variables before starting.");
  process.exit(1);
}
if (!fs.existsSync(DB_FILE)) fs.writeFileSync(DB_FILE, "[]");

const categories = ["Bangla", "Hindi", "Bhojpuri", "DJ Remix", "Baul/Folk", "Sad", "Gojol", "Film Song"];
const featuredTitles = ["Tor Mayay Pore", "Lal Tuktuk Bodhu", "Beiman Pakhi", "Dakat", "Pagol Naki", "Ei To Bhalobasa"];

function readSongs() {
  try { return JSON.parse(fs.readFileSync(DB_FILE, "utf8")); }
  catch { return []; }
}
function writeSongs(songs) {
  const tmp = DB_FILE + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(songs, null, 2));
  fs.renameSync(tmp, DB_FILE);
}
function safeFile(file) {
  return path.basename(file || "");
}
function isAdmin(req) { return Boolean(req.session && req.session.isAdmin); }

app.disable("x-powered-by");
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", "data:"],
      mediaSrc: ["'self'"],
      connectSrc: ["'self'"],
      objectSrc: ["'none'"],
      upgradeInsecureRequests: []
    }
  }
}));
app.use(express.json({ limit: "100kb" }));
app.use(session({
  name: "mmb_admin",
  secret: SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
    maxAge: 8 * 60 * 60 * 1000
  }
}));
app.use("/uploads", express.static(UPLOAD_DIR, {
  fallthrough: false,
  immutable: true,
  maxAge: "7d",
  setHeaders(res, filePath) {
    if (filePath.endsWith(".mp3")) res.setHeader("Content-Type", "audio/mpeg");
  }
}));
app.use(express.static(path.join(__dirname, "public")));

const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: "draft-7", legacyHeaders: false });
const allowedAudio = new Set(["audio/mpeg", "audio/mp3", "application/octet-stream"]);
const allowedImages = new Set(["image/jpeg", "image/png", "image/webp"]);
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, file.fieldname === "audio" ? AUDIO_DIR : ART_DIR),
  filename: (req, file, cb) => {
    const ext = file.fieldname === "audio" ? ".mp3" : (path.extname(file.originalname).toLowerCase() || ".jpg");
    cb(null, `${Date.now()}-${crypto.randomBytes(8).toString("hex")}${ext}`);
  }
});
const upload = multer({
  storage,
  limits: { fileSize: 30 * 1024 * 1024, files: 2 },
  fileFilter: (req, file, cb) => {
    const ok = file.fieldname === "audio"
      ? (allowedAudio.has(file.mimetype) && /\.mp3$/i.test(file.originalname))
      : (file.fieldname === "artwork" && allowedImages.has(file.mimetype) && /\.(jpe?g|png|webp)$/i.test(file.originalname));
    cb(ok ? null : new Error("Upload an MP3 audio file and a JPG, PNG or WEBP artwork image."), ok);
  }
});

app.get("/api/config", (req, res) => res.json({ categories, featuredTitles }));
app.get("/api/songs", (req, res) => {
  const q = String(req.query.q || "").trim().toLowerCase();
  const category = String(req.query.category || "").trim();
  let songs = readSongs();
  if (q) songs = songs.filter(s => `${s.title} ${s.artist || ""} ${s.category || ""} ${s.style || ""}`.toLowerCase().includes(q));
  if (category && categories.includes(category)) songs = songs.filter(s => s.category === category);
  songs.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  res.json(songs.map(({ id, title, artist, category, style, artworkUrl, audioUrl, featured, createdAt }) =>
    ({ id, title, artist, category, style, artworkUrl, audioUrl, featured, createdAt })));
});
app.get("/api/download/:id", (req, res) => {
  const song = readSongs().find(s => s.id === req.params.id);
  if (!song) return res.status(404).send("Song not found");
  const file = path.join(AUDIO_DIR, safeFile(song.audioFile));
  if (!fs.existsSync(file)) return res.status(404).send("Audio file is unavailable");
  const safeTitle = song.title.replace(/[^\w\s-]/g, "").trim().replace(/\s+/g, "-") || "DJ-Mahasen-Track";
  res.download(file, `${safeTitle}-DJ-Mahasen.mp3`);
});

app.post("/api/admin/login", loginLimiter, (req, res) => {
  const supplied = String(req.body.password || "");
  const a = Buffer.from(supplied);
  const b = Buffer.from(ADMIN_PASSWORD);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return res.status(401).json({ error: "Incorrect password." });
  req.session.regenerate(err => {
    if (err) return res.status(500).json({ error: "Could not start admin session." });
    req.session.isAdmin = true;
    res.json({ ok: true });
  });
});
app.post("/api/admin/logout", (req, res) => req.session.destroy(() => res.json({ ok: true })));
app.get("/api/admin/status", (req, res) => res.json({ authenticated: isAdmin(req) }));

app.post("/api/admin/songs", (req, res, next) => {
  if (!isAdmin(req)) return res.status(401).json({ error: "Please sign in again." });
  upload.fields([{ name: "audio", maxCount: 1 }, { name: "artwork", maxCount: 1 }])(req, res, err => {
    if (err) return res.status(400).json({ error: err.message || "Upload failed." });
    try {
      const title = String(req.body.title || "").trim();
      const category = String(req.body.category || "");
      const style = String(req.body.style || "DJ Remix").trim();
      const artist = String(req.body.artist || "DJ Mahasen").trim();
      if (!title || title.length > 120) throw new Error("Enter a song title (maximum 120 characters).");
      if (!categories.includes(category)) throw new Error("Choose a valid category.");
      if (!req.files?.audio?.[0] || !req.files?.artwork?.[0]) throw new Error("Choose both an MP3 file and artwork image.");
      const song = {
        id: crypto.randomUUID(),
        title, category, style: style.slice(0, 80), artist: artist.slice(0, 80),
        audioFile: req.files.audio[0].filename,
        artworkFile: req.files.artwork[0].filename,
        audioUrl: `/uploads/audio/${req.files.audio[0].filename}`,
        artworkUrl: `/uploads/artwork/${req.files.artwork[0].filename}`,
        featured: req.body.featured === "on",
        createdAt: new Date().toISOString()
      };
      const songs = readSongs();
      songs.push(song);
      writeSongs(songs);
      res.status(201).json({ ok: true, song });
    } catch (e) {
      for (const group of Object.values(req.files || {})) for (const f of group) fs.rmSync(f.path, { force: true });
      res.status(400).json({ error: e.message });
    }
  });
});

app.delete("/api/admin/songs/:id", (req, res) => {
  if (!isAdmin(req)) return res.status(401).json({ error: "Please sign in again." });
  const songs = readSongs();
  const song = songs.find(s => s.id === req.params.id);
  if (!song) return res.status(404).json({ error: "Song not found." });
  for (const name of [song.audioFile, song.artworkFile]) {
    const dir = name === song.audioFile ? AUDIO_DIR : ART_DIR;
    fs.rmSync(path.join(dir, safeFile(name)), { force: true });
  }
  writeSongs(songs.filter(s => s.id !== song.id));
  res.json({ ok: true });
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