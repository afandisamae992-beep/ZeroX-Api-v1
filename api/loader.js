const express = require("express");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const app = express();
app.use(express.json({ limit: "2mb" }));

const PORT = process.env.PORT || 3000;
const SIGNING_SECRET = process.env.ZEROX_SIGNING_SECRET || "zerox-change-this-secret-in-prod";
const DATA_FILE = path.join(__dirname, "projects.json");
const USERS_FILE = path.join(__dirname, "users.json");

function readJson(filePath, fallback) {
  if (!fs.existsSync(filePath)) {
    fs.writeFileSync(filePath, JSON.stringify(fallback, null, 2), "utf8");
    return JSON.parse(JSON.stringify(fallback));
  }
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch {
    return JSON.parse(JSON.stringify(fallback));
  }
}

function writeJson(filePath, data) {
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), "utf8");
}

function hashPassword(password) {
  return crypto.createHash("sha256").update(String(password)).digest("hex");
}

function makeSig(token, ownerId) {
  return crypto
    .createHmac("sha256", SIGNING_SECRET)
    .update(`${token}:${ownerId}`)
    .digest("hex")
    .slice(0, 24);
}

function escapeLuaString(str) {
  return String(str)
    .replace(/\\/g, "\\\\")
    .replace(/"/g, '\\"')
    .replace(/\n/g, "\\n");
}

// Seed default admin ZeroX / 081461
function ensureAdminSeed() {
  const users = readJson(USERS_FILE, []);
  if (!users.some((u) => u.role === "admin" || u.displayName === "ZeroX")) {
    users.unshift({
      id: "admin_zerox",
      email: "admin@zerox-api.local",
      displayName: "ZeroX",
      passwordHash: hashPassword("081461"),
      role: "admin",
      createdAt: new Date().toISOString(),
    });
    writeJson(USERS_FILE, users);
  }
  return users;
}

ensureAdminSeed();

// Serve ZeroX Api HTML UI from same origin
app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "zerox-api-v4.html"));
});

// Auth: Register with email, displayName, password
app.post("/api/auth/register", (req, res) => {
  const { email = "", displayName = "", password = "" } = req.body || {};
  const cleanEmail = String(email).trim().toLowerCase();
  const cleanName = String(displayName).trim();

  if (!cleanEmail || !cleanName || String(password).length < 4) {
    return res.status(400).json({ ok: false, error: "กรอกอีเมล ชื่อที่แสดง และรหัสบัญชี (อย่างน้อย 4 ตัวอักษร) ให้ครบ" });
  }
  if (cleanName.toLowerCase() === "zerox") {
    return res.status(400).json({ ok: false, error: "ชื่อนี้สงวนไว้สำหรับแอดมิน" });
  }

  const users = ensureAdminSeed();
  if (users.some((u) => u.email === cleanEmail)) {
    return res.status(409).json({ ok: false, error: "อีเมลนี้ถูกใช้งานแล้ว" });
  }
  if (users.some((u) => u.displayName.toLowerCase() === cleanName.toLowerCase())) {
    return res.status(409).json({ ok: false, error: "ชื่อที่แสดงนี้ถูกใช้งานแล้ว" });
  }

  const user = {
    id: "usr_" + crypto.randomBytes(6).toString("hex"),
    email: cleanEmail,
    displayName: cleanName,
    passwordHash: hashPassword(password),
    role: "user",
    createdAt: new Date().toISOString(),
  };

  users.push(user);
  writeJson(USERS_FILE, users);

  return res.status(201).json({
    ok: true,
    user: { id: user.id, email: user.email, displayName: user.displayName, role: user.role },
  });
});

// Auth: Login (supports email/displayName + password, plus ZeroX / 081461)
app.post("/api/auth/login", (req, res) => {
  const { identifier = "", password = "" } = req.body || {};
  const cleanId = String(identifier).trim();
  const users = ensureAdminSeed();

  if (cleanId === "ZeroX" && String(password) === "081461") {
    const adminUser = users.find((u) => u.displayName === "ZeroX") || users[0];
    return res.json({
      ok: true,
      user: {
        id: adminUser.id,
        email: adminUser.email,
        displayName: adminUser.displayName,
        role: "admin",
      },
    });
  }

  const found = users.find(
    (u) =>
      u.email.toLowerCase() === cleanId.toLowerCase() ||
      u.displayName.toLowerCase() === cleanId.toLowerCase()
  );

  if (!found || found.passwordHash !== hashPassword(password)) {
    return res.status(401).json({ ok: false, error: "ข้อมูลเข้าสู่ระบบไม่ถูกต้อง" });
  }

  return res.json({
    ok: true,
    user: {
      id: found.id,
      email: found.email,
      displayName: found.displayName,
      role: found.role || "user",
    },
  });
});

// List projects (admin sees all, normal user sees only their own)
app.get("/api/projects", (req, res) => {
  const ownerId = String(req.query.ownerId || "");
  const isAdmin = String(req.query.isAdmin || "") === "1";
  const projects = readJson(DATA_FILE, []);

  const visible = isAdmin ? projects : projects.filter((p) => p.ownerId === ownerId);
  return res.json({ ok: true, projects: visible });
});

// Create project
app.post("/api/projects", (req, res) => {
  const {
    name,
    keyless = true,
    accessKey = "",
    sourceCode = "",
    ownerId = "",
    ownerName = "User",
    ownerEmail = "",
  } = req.body || {};

  if (!name || !String(sourceCode).trim() || !ownerId) {
    return res.status(400).json({ ok: false, error: "ข้อมูลโปรเจกต์ไม่ครบถ้วน" });
  }

  const id = "prj_" + crypto.randomBytes(6).toString("hex");
  const token = "zx_" + crypto.randomBytes(12).toString("hex");
  const sig = makeSig(token, String(ownerId));
  const finalKey = String(accessKey).trim() || ("ZX-" + crypto.randomBytes(3).toString("hex").toUpperCase());

  const project = {
    id,
    ownerId: String(ownerId),
    ownerName: String(ownerName),
    ownerEmail: String(ownerEmail),
    name: String(name).trim(),
    keyless: Boolean(keyless),
    accessKey: finalKey,
    sourceCode: String(sourceCode),
    token,
    sig,
    updatedAt: new Date().toISOString(),
  };

  const projects = readJson(DATA_FILE, []);
  projects.unshift(project);
  writeJson(DATA_FILE, projects);

  return res.status(201).json({ ok: true, project });
});

// Update project
app.put("/api/projects/:id", (req, res) => {
  const { id } = req.params;
  const { name, keyless, accessKey, sourceCode, requesterId, isAdmin } = req.body || {};

  const projects = readJson(DATA_FILE, []);
  const idx = projects.findIndex((p) => p.id === id);
  if (idx === -1) {
    return res.status(404).json({ ok: false, error: "ไม่พบโปรเจกต์" });
  }

  if (String(isAdmin) !== "1" && projects[idx].ownerId !== String(requesterId)) {
    return res.status(403).json({ ok: false, error: "ไม่มีสิทธิ์แก้ไขโปรเจกต์ของผู้อื่น" });
  }

  if (typeof name === "string" && name.trim()) projects[idx].name = name.trim();
  if (typeof keyless === "boolean") projects[idx].keyless = keyless;
  if (typeof accessKey === "string" && accessKey.trim()) projects[idx].accessKey = accessKey.trim();
  if (typeof sourceCode === "string" && sourceCode.trim()) projects[idx].sourceCode = sourceCode;
  projects[idx].updatedAt = new Date().toISOString();

  writeJson(DATA_FILE, projects);
  return res.json({ ok: true, project: projects[idx] });
});

// Delete project
app.delete("/api/projects/:id", (req, res) => {
  const { id } = req.params;
  const requesterId = String(req.query.requesterId || "");
  const isAdmin = String(req.query.isAdmin || "") === "1";

  const projects = readJson(DATA_FILE, []);
  const target = projects.find((p) => p.id === id);
  if (!target) {
    return res.status(404).json({ ok: false, error: "ไม่พบโปรเจกต์" });
  }
  if (!isAdmin && target.ownerId !== requesterId) {
    return res.status(403).json({ ok: false, error: "ไม่มีสิทธิ์ลบโปรเจกต์ของผู้อื่น" });
  }

  const next = projects.filter((p) => p.id !== id);
  writeJson(DATA_FILE, next);
  return res.json({ ok: true });
});

// Raw Lua script endpoint for Executor Loaders (/v1/loader/:token or /v1/loader/:token.lua)
app.get(/^\/v1\/loader\/([^/.]+)(?:\.lua)?$/, (req, res) => {
  res.type("text/plain; charset=utf-8");

  const token = req.params[0];
  const sig = String(req.query.sig || "");
  const providedKey = String(req.query.key || "");

  const projects = readJson(DATA_FILE, []);
  const project = projects.find((p) => p.token === token);

  if (!project) {
    return res.status(404).send('warn("[ZeroX Api] ไม่พบสคริปต์หรือลิงก์ไม่ถูกต้อง")');
  }

  const expectedSig = makeSig(project.token, project.ownerId);
  if (!sig || sig !== expectedSig) {
    return res.status(403).send('warn("[ZeroX Api] ลายเซ็นลิงก์ไม่ถูกต้อง")');
  }

  if (!project.keyless && (!providedKey || providedKey !== project.accessKey)) {
    const safeMsg = escapeLuaString(`กรุณาใส่คีย์ที่ถูกต้องสำหรับ "${project.name}"`);
    return res.status(200).send(`warn("[ZeroX Api] ${safeMsg}")`);
  }

  return res.status(200).send(project.sourceCode);
});

app.listen(PORT, () => {
  console.log(`ZeroX Api server running at http://localhost:${PORT}`);
});
