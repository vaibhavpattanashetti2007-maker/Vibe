const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const PORT = Number(process.env.PORT || 3000);
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;
const ROOT = __dirname;
const PUBLIC_DIR = path.join(ROOT, "public");
const DATA_DIR = path.join(ROOT, "data");
const UPLOAD_DIR = path.join(DATA_DIR, "uploads");
const DB_FILE = path.join(DATA_DIR, "database.json");

fs.mkdirSync(PUBLIC_DIR, { recursive: true });
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const subjects = [
  "Anatomy", "Physiology", "Biochemistry", "Pathology", "Pharmacology",
  "Microbiology", "Forensic Medicine", "Community Medicine", "Other Subjects"
];

const seedMaterials = [
  { id: "1", title: "Gross Anatomy - Upper Limb", subject: "Anatomy", year: "1st Year", type: "PDF Notes", description: "Complete upper limb lecture notes with diagrams.", filename: "upper-limb-notes.pdf", size: "8.4 MB", added: "2026-12-26", external: true },
  { id: "2", title: "CVS Physiology Question Bank", subject: "Physiology", year: "1st Year", type: "Question Bank", description: "High-yield cardiovascular system questions.", filename: "cvs-question-bank.pdf", size: "3.1 MB", added: "2026-12-24", external: true },
  { id: "3", title: "Metabolic Pathways Diagram", subject: "Biochemistry", year: "1st Year", type: "Diagram", description: "Quick visual review of key metabolic pathways.", filename: "metabolic-pathways.png", size: "2.8 MB", added: "2026-12-22", external: true },
  { id: "4", title: "General Pathology PYQs", subject: "Pathology", year: "2nd Year", type: "Previous Year", description: "Previous year questions for revision.", filename: "general-pathology-pyq.pdf", size: "5.6 MB", added: "2026-12-20", external: true },
  { id: "5", title: "Antimicrobial Agents Summary", subject: "Pharmacology", year: "2nd Year", type: "PDF Notes", description: "Mechanisms, indications and adverse effects.", filename: "antimicrobial-agents.pdf", size: "4.2 MB", added: "2026-12-18", external: true },
  { id: "6", title: "Microbiology Practical Viva", subject: "Microbiology", year: "2nd Year", type: "Practical / Viva", description: "Common viva questions and practical points.", filename: "microbiology-viva.pdf", size: "1.9 MB", added: "2026-12-16", external: true }
];

function readDb() {
  if (!fs.existsSync(DB_FILE)) {
    const db = { subjects, materials: seedMaterials };
    fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2));
  }
  return JSON.parse(fs.readFileSync(DB_FILE, "utf8"));
}

function writeDb(db) {
  fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2));
}

const sessionSecret = crypto.randomBytes(32).toString("hex");
function sign(value) {
  return crypto.createHmac("sha256", sessionSecret).update(value).digest("hex");
}
function getCookie(req, name) {
  const cookie = req.headers.cookie || "";
  const match = cookie.split(";").map(v => v.trim()).find(v => v.startsWith(name + "="));
  return match ? decodeURIComponent(match.split("=").slice(1).join("=")) : null;
}
function isAdmin(req) {
  const token = getCookie(req, "medstudy_admin");
  return token && sign("admin").length === 64 && crypto.timingSafeEqual(Buffer.from(token), Buffer.from(sign("admin")));
}
function sendJson(res, status, data) {
  res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
  res.end(JSON.stringify(data));
}
function safeFileName(name) {
  return path.basename(name).replace(/[^a-zA-Z0-9._-]/g, "_");
}
function contentType(file) {
  const ext = path.extname(file).toLowerCase();
  return { ".pdf": "application/pdf", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".doc": "application/msword", ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document", ".txt": "text/plain" }[ext] || "application/octet-stream";
}

function parseMultipart(req, boundary) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on("data", chunk => chunks.push(chunk));
    req.on("end", () => {
      try {
        const buffer = Buffer.concat(chunks);
        const delimiter = Buffer.from("--" + boundary);
        const parts = [];
        let start = buffer.indexOf(delimiter);
        while (start !== -1) {
          const next = buffer.indexOf(delimiter, start + delimiter.length);
          if (next === -1) break;
          let part = buffer.subarray(start + delimiter.length, next);
          if (part.subarray(0, 2).toString() === "\r\n") part = part.subarray(2);
          if (part.subarray(part.length - 2).toString() === "\r\n") part = part.subarray(0, part.length - 2);
          parts.push(part);
          start = next;
        }
        const fields = {};
        let file = null;
        for (const part of parts) {
          const headerEnd = part.indexOf("\r\n\r\n");
          if (headerEnd === -1) continue;
          const headers = part.subarray(0, headerEnd).toString();
          const body = part.subarray(headerEnd + 4);
          const nameMatch = headers.match(/name="([^"]+)"/);
          if (!nameMatch) continue;
          const name = nameMatch[1];
          const filenameMatch = headers.match(/filename="([^"]*)"/);
          if (filenameMatch) {
            if (filenameMatch[1]) file = { filename: filenameMatch[1], data: body };
          } else {
            fields[name] = body.toString("utf8");
          }
        }
        resolve({ fields, file });
      } catch (error) { reject(error); }
    });
    req.on("error", reject);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const pathname = decodeURIComponent(url.pathname);

  if (pathname === "/api/materials") {
    const db = readDb();
    return sendJson(res, 200, { subjects: db.subjects, materials: db.materials });
  }

  if (pathname === "/api/login" && req.method === "POST") {
    let body = "";
    req.on("data", chunk => body += chunk);
    req.on("end", () => {
      let password = "";
      try { password = JSON.parse(body).password || ""; } catch {}
      if (ADMIN_PASSWORD && password === ADMIN_PASSWORD) {
        res.writeHead(200, { "Set-Cookie": `medstudy_admin=${encodeURIComponent(sign("admin"))}; HttpOnly; Path=/; SameSite=Strict`, "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true }));
      } else sendJson(res, 401, { error: "Invalid password" });
    });
    return;
  }

  if (pathname === "/api/logout" && req.method === "POST") {
    res.writeHead(200, { "Set-Cookie": "medstudy_admin=; HttpOnly; Path=/; Max-Age=0", "Content-Type": "application/json" });
    return res.end(JSON.stringify({ ok: true }));
  }

  if (pathname === "/api/upload" && req.method === "POST") {
    if (!isAdmin(req)) return sendJson(res, 401, { error: "Admin login required" });
    const contentTypeHeader = req.headers["content-type"] || "";
    const boundaryMatch = contentTypeHeader.match(/boundary=(.+)$/);
    if (!boundaryMatch) return sendJson(res, 400, { error: "Invalid upload" });
    try {
      const { fields, file } = await parseMultipart(req, boundaryMatch[1]);
      if (!file) return sendJson(res, 400, { error: "Choose a file" });
      const db = readDb();
      const storedName = `${Date.now()}-${safeFileName(file.filename)}`;
      fs.writeFileSync(path.join(UPLOAD_DIR, storedName), file.data);
      const material = {
        id: String(Date.now()),
        title: fields.title || file.filename.replace(/\.[^.]+$/, ""),
        subject: fields.subject || "Other Subjects",
        year: fields.year || "General",
        type: fields.type || "PDF Notes",
        description: fields.description || "",
        filename: storedName,
        originalName: file.filename,
        size: file.data.length < 1024 * 1024 ? `${Math.max(1, Math.round(file.data.length / 1024))} KB` : `${(file.data.length / 1024 / 1024).toFixed(1)} MB`,
        added: new Date().toISOString().slice(0, 10)
      };
      db.materials.unshift(material);
      writeDb(db);
      sendJson(res, 200, material);
    } catch (error) { sendJson(res, 500, { error: "Upload failed" }); }
    return;
  }

  if (pathname.startsWith("/api/materials/") && req.method === "DELETE") {
    if (!isAdmin(req)) return sendJson(res, 401, { error: "Admin login required" });
    const id = pathname.split("/").pop();
    const db = readDb();
    const material = db.materials.find(item => item.id === id);
    if (!material) return sendJson(res, 404, { error: "Material not found" });
    db.materials = db.materials.filter(item => item.id !== id);
    writeDb(db);
    if (material.filename && !material.external) {
      const uploadPath = path.join(UPLOAD_DIR, material.filename);
      if (fs.existsSync(uploadPath)) fs.unlinkSync(uploadPath);
    }
    return sendJson(res, 200, { ok: true });
  }

  if (pathname.startsWith("/api/material/")) {
    const id = pathname.split("/").pop();
    const db = readDb();
    const material = db.materials.find(item => item.id === id);
    if (!material) return sendJson(res, 404, { error: "Material not found" });
    if (material.external) return sendJson(res, 200, { preview: false, message: "Demo material" });
    const filePath = path.join(UPLOAD_DIR, material.filename);
    if (!fs.existsSync(filePath)) return sendJson(res, 404, { error: "File not found" });
    res.writeHead(200, {
      "Content-Type": contentType(filePath),
      "Content-Length": fs.statSync(filePath).size,
      "Content-Disposition": `${url.searchParams.get("download") === "1" ? "attachment" : "inline"}; filename="${encodeURIComponent(material.originalName || material.filename)}"`
    });
    return fs.createReadStream(filePath).pipe(res);
  }

  if (pathname === "/api/subjects" && req.method === "POST") {
    if (!isAdmin(req)) return sendJson(res, 401, { error: "Admin login required" });
    let body = "";
    req.on("data", chunk => body += chunk);
    req.on("end", () => {
      try {
        const name = JSON.parse(body).name?.trim();
        if (!name) return sendJson(res, 400, { error: "Subject name required" });
        const db = readDb();
        if (!db.subjects.includes(name)) db.subjects.push(name);
        writeDb(db);
        sendJson(res, 200, { subjects: db.subjects });
      } catch { sendJson(res, 400, { error: "Invalid request" }); }
    });
    return;
  }

  let filePath = path.join(PUBLIC_DIR, pathname === "/" ? "index.html" : pathname.slice(1));
  if (!filePath.startsWith(PUBLIC_DIR)) return sendJson(res, 403, { error: "Forbidden" });
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) filePath = path.join(PUBLIC_DIR, "index.html");
  res.writeHead(200, { "Content-Type": contentType(filePath) });
  fs.createReadStream(filePath).pipe(res);
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`MedStudy Hub running at http://0.0.0.0:${PORT}`);
  if (!ADMIN_PASSWORD) console.warn("Set ADMIN_PASSWORD to enable admin login.");
});
