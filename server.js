import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.join(__dirname, "public");
const dataDir = path.join(__dirname, "data");
const uploadDir = path.join(dataDir, "uploads");
fs.mkdirSync(uploadDir, { recursive: true });

const db = new DatabaseSync(path.join(dataDir, "store.db"));
db.exec(`
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS categories(id INTEGER PRIMARY KEY, name_tj TEXT, name_ru TEXT, name_en TEXT, icon TEXT);
CREATE TABLE IF NOT EXISTS products(id INTEGER PRIMARY KEY, name_tj TEXT, name_ru TEXT, name_en TEXT, description_tj TEXT, description_ru TEXT, description_en TEXT, price REAL, stock INTEGER DEFAULT 0, category_id INTEGER, featured INTEGER DEFAULT 0, image TEXT, active INTEGER DEFAULT 1, FOREIGN KEY(category_id) REFERENCES categories(id));
CREATE TABLE IF NOT EXISTS regions(id INTEGER PRIMARY KEY, name_tj TEXT, name_ru TEXT, name_en TEXT, parent_id INTEGER, delivery_price REAL DEFAULT 0, delivery_days TEXT, active INTEGER DEFAULT 1);
CREATE TABLE IF NOT EXISTS customers(id INTEGER PRIMARY KEY, name TEXT, phone TEXT, password_hash TEXT, created_at TEXT);
CREATE TABLE IF NOT EXISTS orders(id INTEGER PRIMARY KEY, number TEXT UNIQUE, customer_id INTEGER, customer_name TEXT, phone TEXT, region_id INTEGER, city TEXT, street TEXT, address_extra TEXT, delivery_method TEXT, payment_method TEXT, payment_status TEXT DEFAULT 'waiting', status TEXT DEFAULT 'new', subtotal REAL, delivery_fee REAL, total REAL, receipt_path TEXT, rejection_reason TEXT, created_at TEXT, updated_at TEXT, FOREIGN KEY(customer_id) REFERENCES customers(id));
CREATE TABLE IF NOT EXISTS order_items(id INTEGER PRIMARY KEY, order_id INTEGER, product_id INTEGER, quantity INTEGER, price REAL, FOREIGN KEY(order_id) REFERENCES orders(id), FOREIGN KEY(product_id) REFERENCES products(id));
CREATE TABLE IF NOT EXISTS admins(id INTEGER PRIMARY KEY, phone TEXT UNIQUE, password_hash TEXT, name TEXT, role TEXT, permissions TEXT, active INTEGER DEFAULT 1, must_reset INTEGER DEFAULT 1, created_at TEXT);
CREATE TABLE IF NOT EXISTS audit(id INTEGER PRIMARY KEY, admin_id INTEGER, action TEXT, details TEXT, created_at TEXT);
CREATE TABLE IF NOT EXISTS chat_threads(id INTEGER PRIMARY KEY, customer_name TEXT, phone TEXT, order_number TEXT, state TEXT DEFAULT 'new', updated_at TEXT);
CREATE TABLE IF NOT EXISTS chat_messages(id INTEGER PRIMARY KEY, thread_id INTEGER, sender TEXT, message TEXT, attachment TEXT, created_at TEXT, FOREIGN KEY(thread_id) REFERENCES chat_threads(id));
CREATE TABLE IF NOT EXISTS notifications(id INTEGER PRIMARY KEY, customer_id INTEGER, order_id INTEGER, message TEXT, read INTEGER DEFAULT 0, created_at TEXT);
`);
db.exec("CREATE UNIQUE INDEX IF NOT EXISTS idx_customers_phone ON customers(phone)");
for (const column of ["totp_secret", "totp_enabled"]) {
  const exists = db.prepare("PRAGMA table_info(admins)").all().some(row => row.name === column);
  if (!exists) db.exec(`ALTER TABLE admins ADD COLUMN ${column} ${column === "totp_enabled" ? "INTEGER DEFAULT 0" : "TEXT"}`);
}
for (const column of ["brand", "deleted"]) {
  const exists = db.prepare("PRAGMA table_info(products)").all().some(row => row.name === column);
  if (!exists) db.exec(`ALTER TABLE products ADD COLUMN ${column} ${column === "deleted" ? "INTEGER DEFAULT 0" : "TEXT"}`);
}
db.exec(`
CREATE TABLE IF NOT EXISTS product_images(id INTEGER PRIMARY KEY, product_id INTEGER NOT NULL, filename TEXT NOT NULL, position INTEGER DEFAULT 0, created_at TEXT, FOREIGN KEY(product_id) REFERENCES products(id) ON DELETE CASCADE);
CREATE TABLE IF NOT EXISTS password_reset_tokens(id INTEGER PRIMARY KEY, customer_id INTEGER, token_hash TEXT UNIQUE, expires_at TEXT, used INTEGER DEFAULT 0, FOREIGN KEY(customer_id) REFERENCES customers(id));
`);

const now = () => new Date().toISOString();
const withTransaction = fn => {
  db.exec("BEGIN");
  try {
    const result = fn();
    db.exec("COMMIT");
    return result;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
};
const hashSecret = (secret, salt = crypto.randomBytes(16).toString("hex")) => {
  const hash = crypto.pbkdf2Sync(secret, salt, 120000, 32, "sha256").toString("hex");
  return `${salt}:${hash}`;
};
const verifySecret = (secret, stored) => {
  if (!stored || !stored.includes(":")) return false;
  const [salt, hash] = stored.split(":");
  const actual = crypto.pbkdf2Sync(secret, salt, 120000, 32, "sha256").toString("hex");
  return crypto.timingSafeEqual(Buffer.from(hash, "hex"), Buffer.from(actual, "hex"));
};
const normalizePhone = value => {
  let digits = String(value || "").replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("992")) digits = digits.slice(3);
  return digits;
};
function verifyTotp(secret, code) {
  if (!secret || !/^\d{6}$/.test(code || "")) return false;
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const char of secret.toUpperCase().replace(/=+$/, "")) {
    const value = alphabet.indexOf(char);
    if (value < 0) return false;
    bits += value.toString(2).padStart(5, "0");
  }
  const bytes = [];
  for (let i=0;i+8<=bits.length;i+=8) bytes.push(parseInt(bits.slice(i,i+8),2));
  const key = Buffer.from(bytes);
  const counter = Math.floor(Date.now()/30000);
  for (const offset of [-1,0,1]) {
    const buffer = Buffer.alloc(8);
    buffer.writeBigUInt64BE(BigInt(counter+offset));
    const digest = crypto.createHmac("sha1",key).update(buffer).digest();
    const position = digest[digest.length-1] & 15;
    const otp = (digest.readUInt32BE(position) & 0x7fffffff) % 1000000;
    if (otp.toString().padStart(6,"0") === code) return true;
  }
  return false;
}
function base32Encode(buffer) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const byte of buffer) bits += byte.toString(2).padStart(8, "0");
  let output = "";
  for (let i=0;i<bits.length;i+=5) output += alphabet[parseInt(bits.slice(i,i+5).padEnd(5,"0"),2)];
  return output;
}

function seed() {
  const catCount = db.prepare("SELECT COUNT(*) AS n FROM categories").get().n;
  if (!catCount) {
    const cat = db.prepare("INSERT INTO categories(name_tj,name_ru,name_en,icon) VALUES(?,?,?,?)");
    const cats = [
      ["Ғилофҳо", "Чехлы", "Cases", "phone"],
      ["Пуркунандар", "Зарядки", "Chargers", "bolt"],
      ["Кабелҳо", "Кабели", "Cables", "cable"],
      ["Наушникҳо", "Наушники", "Headphones", "headphones"],
      ["Шабака", "Сети", "Networking", "wifi"],
      ["Муҳофизат", "Защита", "Protection", "shield"]
    ];
    cats.forEach(c => cat.run(...c));
  }
  const productCount = db.prepare("SELECT COUNT(*) AS n FROM products").get().n;
  if (!productCount) {
    const productInsert = db.prepare(`INSERT INTO products(name_tj,name_ru,name_en,description_tj,description_ru,description_en,price,stock,category_id,featured,image) VALUES(?,?,?,?,?,?,?,?,?,?,?)`);
    const products = [
      ["Ғилофи Premium MagSafe", "Premium MagSafe чехол", "Premium MagSafe Case", "Муҳофизати устувор ва заряди бесим.", "Надежная защита и беспроводная зарядка.", "Reliable protection with wireless charging.", 189, 28, 1, 1, "https://images.unsplash.com/photo-1601784551446-20c9e07cdbdb?w=900"],
      ["Пуркунандаи 65W", "Зарядка 65W", "65W Fast Charger", "Технологияи зарядкунии зуд барои барномаҳои васеъ.", "Технология быстрой зарядки для широкого спектра устройств.", "Fast charging technology for a wide range of devices.", 249, 16, 2, 1, "https://images.unsplash.com/photo-1583394838336-acd977736f90?w=900"],
      ["Кабели USB-C 2м", "USB-C кабель 2м", "USB-C Cable 2m", "Кабели муҳофизатшудаи 100W.", "Защищённый кабель с поддержкой 100W.", "Braided 100W cable.", 79, 42, 3, 0, "https://images.unsplash.com/photo-1591290619762-c588f5c7e7e4?w=900"],
      ["Гӯшмонаки Bluetooth", "Bluetooth гарнитура", "Bluetooth Earphones", "Садои ҷиддӣ ва микрофони равшан.", "Чистый звук и микрофон.", "Clear sound and microphone.", 299, 9, 4, 1, "https://images.unsplash.com/photo-1505740420928-5e560c06d30e?w=900"],
      ["Router Wi‑Fi 6", "Wi-Fi 6 роутер", "Wi-Fi 6 Router", "Пайвасти зуд ва стабиль барои хонавода.", "Быстрое и стабильное подключение.", "Fast stable whole-home connectivity.", 899, 7, 5, 1, "https://images.unsplash.com/photo-1606904825846-647eb41053f2?w=900"],
      ["Муҳофизаткунандаи шишагӣ", "Стеклянный протектор", "Tempered Glass", "Муҳофизат аз харош ва зарба.", "Защита от царапин и ударов.", "Scratch and impact protection.", 59, 55, 6, 0, "https://images.unsplash.com/photo-1603891128711-11b4b03bb138?w=900"]
    ];
    products.forEach(row => productInsert.run(...row));
  }
  const regionCount = db.prepare("SELECT COUNT(*) AS n FROM regions").get().n;
  if (!regionCount) {
    const r = db.prepare("INSERT INTO regions(name_tj,name_ru,name_en,parent_id,delivery_price,delivery_days) VALUES(?,?,?,?,?,?)");
    r.run("Вилояти Суғд","Согдийская область","Sughd Region",null,45,"2-4 рӯз");
    r.run("Вилояти Хатлон","Хатлонская область","Khatlon Region",null,45,"2-5 рӯз");
    r.run("Вилояти Мухтори Кӯҳистони Бадахшон","ГБАО","GBAO",null,85,"5-8 рӯз");
    r.run("Ноҳияҳои тобеи ҷумҳурӣ","Районы республиканского подчинения","Districts of Republican Subordination",null,55,"3-6 рӯз");
    r.run("Душанбе","Душанбе","Dushanbe",null,25,"1-2 рӯз");
  }
  const localImages = {
    "1601784551446-20c9e07cdbdb": "/assets/case.svg",
    "1583394838336-acd977736f90": "/assets/charger.svg",
    "1591290619762-c588f5c7e7e4": "/assets/cable.svg",
    "1505740420928-5e560c06d30e": "/assets/headphones.svg",
    "1606904825846-647eb41053f2": "/assets/router.svg",
    "1603891128711-11b4b03bb138": "/assets/protection.svg"
  };
  for (const [oldFragment, localPath] of Object.entries(localImages)) {
    db.prepare("UPDATE products SET image=? WHERE image LIKE ? AND COALESCE(deleted,0)=0").run(localPath, `%${oldFragment}%`);
  }
  const primaryPhone = process.env.ACSESUA_ADMIN1_PHONE;
  const primaryCode = process.env.ACSESUA_ADMIN1_CODE;
  if (primaryPhone && primaryCode) {
    const oldPrimary = db.prepare("SELECT * FROM admins WHERE phone IN ('200800184','200801084') ORDER BY id LIMIT 1").get();
    if (oldPrimary && oldPrimary.phone !== primaryPhone) {
      const duplicate = db.prepare("SELECT id FROM admins WHERE phone=?").get(primaryPhone);
      if (!duplicate) {
        db.prepare("UPDATE admins SET phone=?,password_hash=?,name=?,role=?,permissions=?,must_reset=1 WHERE id=?")
          .run(primaryPhone, hashSecret(primaryCode), "Админ 1", "owner", "all", oldPrimary.id);
      }
    }
  }
  for (let i = 1; i <= 3; i++) {
    const phone = process.env[`ACSESUA_ADMIN${i}_PHONE`];
    const code = process.env[`ACSESUA_ADMIN${i}_CODE`];
    const totpSecret = process.env[`ACSESUA_ADMIN${i}_TOTP_SECRET`];
    if (phone && code) {
      const exists = db.prepare("SELECT id FROM admins WHERE phone=?").get(phone);
      if (!exists) db.prepare("INSERT INTO admins(phone,password_hash,name,role,permissions,must_reset,created_at) VALUES(?,?,?,?,?,?,?)").run(phone, hashSecret(code), `Админ ${i}`, i === 1 ? "owner" : "admin", i === 1 ? "all" : "products,orders,payments,chat", 1, now());
      else {
        const resetRequired = db.prepare("SELECT must_reset FROM admins WHERE phone=?").get(phone);
        if (resetRequired?.must_reset === 1) db.prepare("UPDATE admins SET password_hash=? WHERE phone=?").run(hashSecret(code), phone);
      }
      if (totpSecret) db.prepare("UPDATE admins SET totp_secret=?,totp_enabled=1 WHERE phone=?").run(totpSecret, phone);
    }
  }
}
seed();

const sessions = new Map();
const customerSessions = new Map();
const loginAttempts = new Map();

function json(res, status, body) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  res.end(JSON.stringify(body));
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", chunk => {
      size += chunk.length;
      if (size > 12_000_000) { reject(new Error("PAYLOAD_TOO_LARGE")); req.destroy(); return; }
      chunks.push(chunk);
    });
    req.on("end", () => {
      try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : {}); }
      catch { reject(new Error("INVALID_JSON")); }
    });
  });
}
function auth(req) {
  const token = req.headers.authorization?.replace(/^Bearer /, "");
  return token ? sessions.get(token) : null;
}
function customerAuth(req) {
  const token = req.headers.authorization?.replace(/^Bearer /, "");
  return token ? customerSessions.get(token) : null;
}
function requireAdmin(req, res, permission = "all") {
  const admin = auth(req);
  if (!admin || db.prepare("SELECT active FROM admins WHERE id=?").get(admin.id)?.active !== 1) {
    json(res, 401, { error: "Иҷозати воридшавӣ лозим аст" }); return null;
  }
  if (permission !== "all" && admin.permissions !== "all" && !admin.permissions.split(",").includes(permission)) {
    json(res, 403, { error: "Иҷозат вуҷуд надорад" }); return null;
  }
  return admin;
}
function audit(adminId, action, details) {
  db.prepare("INSERT INTO audit(admin_id,action,details,created_at) VALUES(?,?,?,?)").run(adminId, action, details, now());
}
function translateRow(row, prefix, lang) {
  const value = row[`${prefix}_${lang}`] || row[`${prefix}_tj`] || row[prefix];
  return value;
}
function publicProduct(row, lang) {
  const images = db.prepare("SELECT filename FROM product_images WHERE product_id=? ORDER BY position,id").all(row.id).map(x => `/uploads/${x.filename}`);
  return {
    id: row.id,
    name: translateRow(row, "name", lang),
    description: translateRow(row, "description", lang),
    price: row.price,
    stock: row.stock,
    categoryId: row.category_id,
    featured: !!row.featured,
    image: row.image,
    images: images.length ? images : (row.image ? [row.image] : []),
    brand: row.brand || "",
    available: row.active === 1 && row.stock > 0
  };
}
function sendStatic(req, res, pathname) {
  let file = pathname === "/" ? "index.html" : decodeURIComponent(pathname).replace(/^\/+/, "");
  const resolved = path.resolve(publicDir, file);
  if (!resolved.startsWith(publicDir + path.sep) && resolved !== path.join(publicDir, "index.html")) { json(res, 403, { error: "Forbidden" }); return; }
  fs.readFile(resolved, (err, data) => {
    if (err) { fs.readFile(path.join(publicDir, "index.html"), (e, fallback) => e ? json(res, 404, { error: "Not found" }) : res.end(fallback)); return; }
    const ext = path.extname(resolved);
    const type = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml", ".webp": "image/webp" }[ext] || "application/octet-stream";
    res.writeHead(200, { "Content-Type": type, "Cache-Control": ext === ".html" || ext === ".js" ? "no-cache" : "public, max-age=3600" });
    res.end(data);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  const pathname = url.pathname;

  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  if (!process.env.ALLOW_FRAMING) res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Content-Security-Policy", "default-src 'self'; img-src 'self' https://images.unsplash.com data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'");

  if (!["GET", "HEAD", "POST", "PUT", "DELETE"].includes(req.method)) { json(res, 405, { error: "Method not allowed" }); return; }
  if (req.method !== "GET" && req.headers.origin) {
    const origin = new URL(req.headers.origin);
    if (origin.host !== req.headers.host) { json(res, 403, { error: "CSRF_origin_rejected" }); return; }
  }

  try {
    if (pathname.startsWith("/uploads/")) {
      const filename = path.basename(pathname);
      const resolved = path.join(uploadDir, filename);
      if (!fs.existsSync(resolved)) return json(res, 404, { error:"Файл ёфт нашуд" });
      const ext = path.extname(filename).toLowerCase();
      const type = { ".jpg":"image/jpeg", ".jpeg":"image/jpeg", ".png":"image/png", ".webp":"image/webp" }[ext];
      if (!type) return json(res, 404, { error:"Формати файл нодуруст аст" });
      res.writeHead(200, { "Content-Type":type, "Cache-Control":"public, max-age=86400", "X-Content-Type-Options":"nosniff" });
      if (req.method === "HEAD") res.end();
      else fs.createReadStream(resolved).pipe(res);
      return;
    }
    if (pathname.startsWith("/api/")) {
      const lang = ["tj", "ru", "en"].includes(url.searchParams.get("lang")) ? url.searchParams.get("lang") : "tj";
      if (req.method === "GET" && pathname === "/api/products") {
        const category = url.searchParams.get("category");
        const search = url.searchParams.get("q")?.trim();
        let sql = "SELECT * FROM products WHERE active=1 AND COALESCE(deleted,0)=0";
        const params = [];
        if (category) { sql += " AND category_id=?"; params.push(Number(category)); }
        if (search) { sql += " AND (name_tj LIKE ? OR name_ru LIKE ? OR name_en LIKE ?)"; params.push(`%${search}%`, `%${search}%`, `%${search}%`); }
        sql += " ORDER BY featured DESC, id DESC";
        const rows = db.prepare(sql).all(...params);
        return json(res, 200, rows.map(row => publicProduct(row, lang)));
      }
      if (req.method === "GET" && pathname === "/api/categories") {
        const rows = db.prepare("SELECT * FROM categories").all();
        return json(res, 200, rows.map(r => ({ id: r.id, name: translateRow(r, "name", lang), icon: r.icon })));
      }
      if (req.method === "GET" && pathname === "/api/regions") {
        const rows = db.prepare("SELECT * FROM regions WHERE active=1 ORDER BY id").all();
        return json(res, 200, rows.map(r => ({ id: r.id, name: translateRow(r, "name", lang), parentId: r.parent_id, deliveryPrice: r.delivery_price, deliveryDays: r.delivery_days })));
      }
      if (req.method === "POST" && pathname === "/api/auth/customer/register") {
        const body = await readBody(req);
        const phone = normalizePhone(body.phone);
        if (!body.name?.trim() || body.name.trim().length < 2) return json(res, 400, { error:"Ном бояд ҳадди ақал 2 аломат бошад" });
        if (!/^\d{9}$/.test(phone)) return json(res, 400, { error:"Рақами телефон бояд 9 рақам бошад, масалан 900123456" });
        if (!body.password || body.password.length < 8) {
          return json(res, 400, { error:"Парол бояд ҳадди ақал 8 аломат бошад" });
        }
        const exists = db.prepare("SELECT id FROM customers WHERE phone=?").get(phone);
        if (exists) return json(res, 409, { error: "Ин рақам аллакай сабти ном шудааст" });
        const result = db.prepare("INSERT INTO customers(name,phone,password_hash,created_at) VALUES(?,?,?,?)").run(body.name.trim(), phone, hashSecret(body.password), now());
        const token = crypto.randomBytes(32).toString("hex");
        const customer = { id:Number(result.lastInsertRowid), name:body.name.trim(), phone };
        customerSessions.set(token, customer);
        return json(res, 201, { token, customer });
      }
      if (req.method === "POST" && pathname === "/api/auth/customer/login") {
        const body = await readBody(req);
        const phone = normalizePhone(body.phone);
        if (!/^\d{9}$/.test(phone) || !body.password) return json(res, 400, { error:"Рақами телефон ё парол пурра ё нодуруст аст" });
        const customer = db.prepare("SELECT * FROM customers WHERE phone=?").get(phone);
        if (!customer || !verifySecret(body.password || "", customer.password_hash)) return json(res, 401, { error: "Рақам ё парол нодуруст аст" });
        const token = crypto.randomBytes(32).toString("hex");
        const sessionCustomer = { id:customer.id, name:customer.name, phone:customer.phone };
        customerSessions.set(token, sessionCustomer);
        return json(res, 200, { token, customer:sessionCustomer });
      }
      if (req.method === "GET" && pathname === "/api/customer/me") {
        const customer = customerAuth(req);
        if (!customer) return json(res, 401, { error: "Аввал ворид шавед" });
        const orders = db.prepare("SELECT * FROM orders WHERE customer_id=? ORDER BY id DESC").all(customer.id);
        return json(res, 200, { customer, orders });
      }
      if (req.method === "POST" && pathname === "/api/orders") {
        const body = await readBody(req);
        if (!customerAuth(req)) return json(res, 401, { error: "Барои фармоиш аввал сабти ном кунед" });
        if (!body.customerName || !/^(\+992)?[0-9]{9}$/.test(body.phone || "") || !body.regionId || !body.city || !Array.isArray(body.items) || !body.items.length) {
          return json(res, 400, { error: "Маълумоти фармоиш нопурра ё нодуруст аст" });
        }
        const transaction = () => withTransaction(() => {
          const customer = customerAuth(req);
          let subtotal = 0;
          const cleanItems = [];
          for (const item of body.items) {
            const product = db.prepare("SELECT * FROM products WHERE id=? AND active=1").get(item.id);
            if (!product || product.stock < item.quantity || item.quantity < 1 || item.quantity > 99) throw new Error("INVALID_ITEM");
            subtotal += product.price * item.quantity;
            cleanItems.push({ id: product.id, quantity: item.quantity, price: product.price });
          }
          const region = db.prepare("SELECT * FROM regions WHERE id=? AND active=1").get(body.regionId);
          if (!region) throw new Error("INVALID_REGION");
          const delivery = Number(region.delivery_price);
          const total = subtotal + delivery;
          const number = `AT-${Date.now().toString(36).toUpperCase()}-${crypto.randomInt(100, 999)}`;
          db.prepare(`INSERT INTO orders(number,customer_id,customer_name,phone,region_id,city,street,address_extra,delivery_method,payment_method,payment_status,status,subtotal,delivery_fee,total,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
            .run(number, customer?.id || null, body.customerName.trim(), body.phone.trim(), region.id, body.city.trim(), body.street?.trim() || "", body.addressExtra?.trim() || "", body.deliveryMethod || "courier", body.paymentMethod || "dushambe_city", "waiting", "new", subtotal, delivery, total, now(), now());
          const orderId = db.prepare("SELECT id FROM orders WHERE number=?").get(number).id;
          const itemStmt = db.prepare("INSERT INTO order_items(order_id,product_id,quantity,price) VALUES(?,?,?,?)");
          for (const item of cleanItems) { itemStmt.run(orderId, item.id, item.quantity, item.price); }
          db.prepare("INSERT INTO notifications(customer_id,order_id,message,created_at) VALUES(NULL,?,?,?)").run(orderId, "Фармоиши шумо қабул шуд.", now());
          return { number, orderId, total };
        });
        try { const order = transaction(); return json(res, 201, order); }
        catch (error) { console.error("ORDER_CREATE_ERROR", error.message); return json(res, 400, { error: error.message === "INVALID_ITEM" ? "Маҳсулот ё захира нодуруст аст" : "Минтақа ё маълумоти фармоиш нодуруст аст" }); }
      }
      if (req.method === "POST" && pathname === "/api/payments/receipt") {
        const body = await readBody(req);
        if (!body.orderNumber || !body.dataUrl || !/^data:image\/(png|jpeg|webp);base64,/i.test(body.dataUrl)) return json(res, 400, { error: "Расиди нодуруст ё дархост нопурра аст" });
        const matches = body.dataUrl.match(/^data:image\/(png|jpeg|webp);base64,(.*)$/i);
        const buffer = Buffer.from(matches[2], "base64");
        if (buffer.length > 1_500_000) return json(res, 400, { error: "Андозаи расид аз ҳад зиёд аст" });
        const ext = matches[1].toLowerCase() === "jpeg" ? "jpg" : matches[1].toLower();
        const order = db.prepare("SELECT * FROM orders WHERE number=?").get(body.orderNumber);
        if (!order) return json(res, 404, { error: "Фармоиш ёфт нашуд" });
        const filename = `${order.id}-${crypto.randomBytes(8).toString("hex")}.${ext}`;
        fs.writeFileSync(path.join(uploadDir, filename), buffer);
        db.prepare("UPDATE orders SET receipt_path=?,payment_status='waiting',updated_at=? WHERE id=?").run(filename, now(), order.id);
        return json(res, 200, { success: true });
      }
      if (req.method === "POST" && pathname === "/api/chat/threads") {
        const body = await readBody(req);
        if (!body.name || !body.message) return json(res, 400, { error: "Ном ва паём ҳатмианд" });
        const result = db.prepare("INSERT INTO chat_threads(customer_name,phone,order_number,state,updated_at) VALUES(?,?,?,?,?)").run(body.name.trim(), body.phone || "", body.orderNumber || "", "new", now());
        db.prepare("INSERT INTO chat_messages(thread_id,sender,message,created_at) VALUES(?,?,?,?)").run(result.lastInsertRowid, "customer", body.message.trim(), now());
        return json(res, 201, { threadId: Number(result.lastInsertRowid) });
      }

      if (req.method === "POST" && pathname === "/api/auth/admin/login") {
        const body = await readBody(req);
        const key = normalizePhone(body.phone);
        const code = String(body.code || body.password || "").trim();
        const attempts = loginAttempts.get(key) || { count: 0, until: 0 };
        if (Date.now() < attempts.until) return json(res, 429, { error: "Кӯшишҳои зиёд: баъдтар санҷед" });
        const admin = db.prepare("SELECT * FROM admins WHERE phone=? AND active=1").get(key);
        if (!admin || !verifySecret(code, admin.password_hash)) {
          attempts.count++;
          if (attempts.count >= 5) attempts.until = Date.now() + 15 * 60 * 1000;
          loginAttempts.set(key, attempts);
          return json(res, 401, { error: "Телефон ё коди воридшавӣ нодуруст аст" });
        }
        if (admin.totp_enabled === 1 && !verifyTotp(admin.totp_secret, body.totp)) {
          return json(res, 401, { error: "Коди 2FA нодуруст аст" });
        }
        loginAttempts.delete(key);
        const token = crypto.randomBytes(32).toString("hex");
        sessions.set(token, { id: admin.id, name: admin.name, role: admin.role, permissions: admin.permissions, mustReset: !!admin.must_reset });
        return json(res, 200, { token, name: admin.name, role: admin.role, mustReset: !!admin.must_reset });
      }
      if (req.method === "POST" && pathname === "/api/auth/admin/reset") {
        const admin = requireAdmin(req, res); if (!admin) return;
        const body = await readBody(req);
        if (!body.password || body.password.length < 12) return json(res, 400, { error: "Парол ҳадди ақал 12 аломат бошад" });
        db.prepare("UPDATE admins SET password_hash=?,must_reset=0 WHERE id=?").run(hashSecret(body.password), admin.id);
        admin.mustReset = false;
        audit(admin.id, "admin_password_reset", "Пароли аввалин иваз шуд");
        return json(res, 200, { success: true });
      }
      if (req.method === "POST" && pathname === "/api/auth/admin/2fa/setup") {
        const admin = requireAdmin(req, res); if (!admin) return;
        const secret = base32Encode(crypto.randomBytes(20));
        db.prepare("UPDATE admins SET totp_secret=? WHERE id=?").run(secret, admin.id);
        audit(admin.id, "admin_2fa_secret_created", "Secret-и 2FA сохта шуд");
        const url = `otpauth://totp/acsesuar_tjk__:${encodeURIComponent(admin.name)}?secret=${secret}&issuer=acsesuar_tjk__&digits=6&period=30`;
        return json(res, 200, { secret, otpauthUrl:url });
      }
      if (req.method === "POST" && pathname === "/api/auth/admin/2fa/verify") {
        const admin = requireAdmin(req, res); if (!admin) return;
        const body = await readBody(req);
        const row = db.prepare("SELECT totp_secret FROM admins WHERE id=?").get(admin.id);
        if (!verifyTotp(row?.totp_secret, body.code)) return json(res, 400, { error: "Коди 2FA нодуруст ё иддае гузаштааст" });
        db.prepare("UPDATE admins SET totp_enabled=1 WHERE id=?").run(admin.id);
        audit(admin.id, "admin_2fa_enabled", "2FA фаъол шуд");
        return json(res, 200, { success:true });
      }
      if (req.method === "GET" && pathname === "/api/admin/dashboard") {
        const admin = requireAdmin(req, res); if (!admin) return;
        const orders = db.prepare("SELECT COUNT(*) n FROM orders").get().n;
        const revenue = db.prepare("SELECT COALESCE(SUM(total),0) n FROM orders WHERE payment_status='confirmed'").get().n;
        const pending = db.prepare("SELECT COUNT(*) n FROM orders WHERE status='new'").get().n;
        const receipts = db.prepare("SELECT COUNT(*) n FROM orders WHERE payment_status='waiting' AND receipt_path IS NOT NULL").get().n;
        return json(res, 200, { orders, revenue, pending, receipts });
      }
      if (req.method === "GET" && pathname === "/api/admin/orders") {
        const admin = requireAdmin(req, res, "orders"); if (!admin) return;
        const rows = db.prepare("SELECT o.*,r.name_tj region_name FROM orders o LEFT JOIN regions r ON r.id=o.region_id ORDER BY o.id DESC").all();
        return json(res, 200, rows);
      }
      if (req.method === "GET" && pathname === "/api/admin/customers") {
        const admin = requireAdmin(req, res, "customers"); if (!admin) return;
        const rows = db.prepare("SELECT c.id,c.name,c.phone,c.created_at,(SELECT COUNT(*) FROM orders o WHERE o.customer_id=c.id) order_count FROM customers c ORDER BY c.id DESC").all();
        return json(res, 200, rows);
      }
      if (req.method === "POST" && /^\/api\/admin\/orders\/\d+\/(?:status|payment)$/.test(pathname)) {
        const permission = pathname.endsWith("/payment") ? "payments" : "orders";
        const admin = requireAdmin(req, res, permission); if (!admin) return;
        const id = Number(pathname.match(/\/orders\/(\d+)/)[1]);
        const body = await readBody(req);
        if (pathname.endsWith("/status")) {
          db.prepare("UPDATE orders SET status=?,updated_at=? WHERE id=?").run(body.status, now(), id);
          audit(admin.id, "order_status_changed", `order=${id};status=${body.status}`);
        } else {
          const order = db.prepare("SELECT * FROM orders WHERE id=?").get(id);
          if (!order) return json(res, 404, { error: "Фармоиш ёфт нашуд" });
          const nextStatus = body.status === "confirmed" ? "confirmed" : "rejected";
          if (nextStatus === "confirmed" && order.payment_status !== "confirmed") {
            const transaction = () => withTransaction(() => {
              const items = db.prepare("SELECT * FROM order_items WHERE order_id=?").all(id);
              for (const item of items) {
                const product = db.prepare("SELECT stock FROM products WHERE id=?").get(item.product_id);
                if (!product || product.stock < item.quantity) throw new Error("INSUFFICIENT_STOCK");
              }
              for (const item of items) db.prepare("UPDATE products SET stock=stock-? WHERE id=?").run(item.quantity, item.product_id);
            });
            try { transaction(); } catch (error) { return json(res, 409, { error: "Захира барои ҳамин фармоиш кифоя нест" }); }
          }
          db.prepare("UPDATE orders SET payment_status=?,rejection_reason=?,status=?,updated_at=? WHERE id=?").run(nextStatus, body.reason || "", nextStatus === "confirmed" ? "payment_confirmed" : "new", now(), id);
          audit(admin.id, "payment_status_changed", `order=${id};status=${nextStatus}`);
        }
        return json(res, 200, { success: true });
      }
      if (req.method === "GET" && pathname === "/api/admin/products") {
        const admin = requireAdmin(req, res, "products"); if (!admin) return;
        const rows = db.prepare("SELECT * FROM products ORDER BY id DESC").all();
        return json(res, 200, rows.map(row => ({ ...row, images: db.prepare("SELECT id,filename FROM product_images WHERE product_id=? ORDER BY position,id").all(row.id).map(image => ({ id:image.id, url:`/uploads/${image.filename}` })) })));
      }
      if (req.method === "POST" && pathname === "/api/admin/products") {
        const admin = requireAdmin(req, res, "products"); if (!admin) return;
        const b = await readBody(req);
        if (!b.name_tj?.trim() || !Number.isFinite(Number(b.price)) || Number(b.price) < 0 || !Number.isInteger(Number(b.stock)) || Number(b.stock) < 0) return json(res, 400, { error: "Ном, нарх ё миқдори захира нодуруст аст" });
        const result = db.prepare("INSERT INTO products(name_tj,name_ru,name_en,description_tj,description_ru,description_en,price,stock,category_id,featured,image,active,brand,deleted) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,0)").run(b.name_tj.trim(),b.name_ru||b.name_tj,b.name_en||b.name_tj,b.description_tj||"",b.description_ru||"",b.description_en||"",Number(b.price),Number(b.stock),Number(b.category_id)||1,b.featured?1:0,b.image||"",b.active===0?0:1,b.brand?.trim()||"");
        audit(admin.id, "product_created", `product=${result.lastInsertRowid}`);
        return json(res, 201, { id: Number(result.lastInsertRowid) });
      }
      if (req.method === "PUT" && /^\/api\/admin\/products\/\d+$/.test(pathname)) {
        const admin = requireAdmin(req, res, "products"); if (!admin) return;
        const id = Number(pathname.split("/").pop());
        const b = await readBody(req);
        if (!b.name_tj?.trim() || !Number.isFinite(Number(b.price)) || Number(b.price) < 0 || !Number.isInteger(Number(b.stock)) || Number(b.stock) < 0) return json(res, 400, { error: "Маълумоти маҳсулот нодуруст аст" });
        db.prepare("UPDATE products SET name_tj=?,name_ru=?,name_en=?,description_tj=?,description_ru=?,description_en=?,price=?,stock=?,category_id=?,featured=?,active=?,brand=?,deleted=0 WHERE id=?").run(b.name_tj.trim(),b.name_ru||b.name_tj,b.name_en||b.name_tj,b.description_tj||"",b.description_ru||"",b.description_en||"",Number(b.price),Number(b.stock),Number(b.category_id)||1,b.featured?1:0,b.active===0?0:1,b.brand?.trim()||"",id);
        audit(admin.id, "product_updated", `product=${id}`);
        return json(res, 200, { success: true });
      }
      if (req.method === "DELETE" && /^\/api\/admin\/products\/\d+$/.test(pathname)) {
        const admin = requireAdmin(req, res, "products"); if (!admin) return;
        const id = Number(pathname.split("/").pop());
        db.prepare("UPDATE products SET deleted=1,active=0 WHERE id=?").run(id);
        audit(admin.id, "product_deleted", `product=${id}`);
        return json(res, 200, { success:true });
      }
      if (req.method === "DELETE" && /^\/api\/admin\/product-images\/\d+$/.test(pathname)) {
        const admin = requireAdmin(req, res, "products"); if (!admin) return;
        const id = Number(pathname.split("/").pop());
        const image = db.prepare("SELECT * FROM product_images WHERE id=?").get(id);
        if (!image) return json(res, 404, { error:"Акс ёфт нашуд" });
        fs.rmSync(path.join(uploadDir, image.filename), { force:true });
        db.prepare("DELETE FROM product_images WHERE id=?").run(id);
        const remaining = db.prepare("SELECT filename FROM product_images WHERE product_id=? ORDER BY position,id LIMIT 1").get(image.product_id);
        db.prepare("UPDATE products SET image=? WHERE id=?").run(remaining ? `/uploads/${remaining.filename}` : "", image.product_id);
        audit(admin.id, "product_image_deleted", `image=${id};product=${image.product_id}`);
        return json(res, 200, { success:true });
      }
      if (req.method === "POST" && /^\/api\/admin\/products\/\d+\/images$/.test(pathname)) {
        const admin = requireAdmin(req, res, "products"); if (!admin) return;
        const id = Number(pathname.match(/products\/(\d+)/)[1]);
        if (!db.prepare("SELECT id FROM products WHERE id=?").get(id)) return json(res, 404, { error:"Маҳсулот ёфт нашуд" });
        const body = await readBody(req);
        const files = Array.isArray(body.files) ? body.files : [];
        if (!files.length) return json(res, 400, { error:"Акс интихоб нашудааст" });
        const saved = [];
        for (const file of files) {
          const match = typeof file.dataUrl === "string" && file.dataUrl.match(/^data:image\/(png|jpeg|jpg|webp);base64,(.+)$/i);
          if (!match) return json(res, 400, { error:"Формати акс бояд JPG, JPEG, PNG ё WEBP бошад" });
          const buffer = Buffer.from(match[2], "base64");
          if (!buffer.length || buffer.length > 5_000_000) return json(res, 400, { error:"Ҳар акс бояд то 5 MB бошад" });
          const ext = match[1].toLowerCase() === "jpeg" || match[1].toLowerCase() === "jpg" ? "jpg" : match[1].toLowerCase();
          const filename = `product-${id}-${crypto.randomBytes(10).toString("hex")}.${ext}`;
          fs.writeFileSync(path.join(uploadDir, filename), buffer);
          const result = db.prepare("INSERT INTO product_images(product_id,filename,position,created_at) VALUES(?,?,?,?)").run(id, filename, saved.length, now());
          saved.push({ id:Number(result.lastInsertRowid), url:`/uploads/${filename}` });
        }
        const first = saved[0]?.url;
        if (first) db.prepare("UPDATE products SET image=? WHERE id=? AND (image IS NULL OR image='')").run(first, id);
        audit(admin.id, "product_images_uploaded", `product=${id};count=${saved.length}`);
        return json(res, 201, { images:saved });
      }
      if (req.method === "GET" && pathname === "/api/admin/chat") {
        const admin = requireAdmin(req, res, "chat"); if (!admin) return;
        const threads = db.prepare("SELECT t.*, (SELECT message FROM chat_messages m WHERE m.thread_id=t.id ORDER BY m.id DESC LIMIT 1) last_message FROM chat_threads t ORDER BY t.updated_at DESC").all();
        return json(res, 200, threads);
      }
      if (req.method === "POST" && /^\/api\/admin\/chat\/\d+\/reply$/.test(pathname)) {
        const admin = requireAdmin(req, res, "chat"); if (!admin) return;
        const id = Number(pathname.match(/chat\/(\d+)/)[1]);
        const b = await readBody(req);
        if (!b.message) return json(res, 400, { error: "Паём холӣ аст" });
        db.prepare("INSERT INTO chat_messages(thread_id,sender,message,created_at) VALUES(?,?,?,?)").run(id, "manager", b.message.trim(), now());
        db.prepare("UPDATE chat_threads SET state='answered',updated_at=? WHERE id=?").run(now(), id);
        return json(res, 200, { success: true });
      }
      if (req.method === "GET" && /^\/api\/admin\/chat\/\d+$/.test(pathname)) {
        const admin = requireAdmin(req, res, "chat"); if (!admin) return;
        const id = Number(pathname.split("/").pop());
        return json(res, 200, db.prepare("SELECT * FROM chat_messages WHERE thread_id=? ORDER BY id").all(id));
      }
      return json(res, 404, { error: "API route not found" });
    }
    return sendStatic(req, res, pathname);
  } catch (error) {
    if (error.message === "PAYLOAD_TOO_LARGE") return json(res, 413, { error: "Payload too large" });
    if (error.message === "INVALID_JSON") return json(res, 400, { error: "JSON нодуруст аст" });
    console.error(error);
    return json(res, 500, { error: "Хатогии дохилӣ" });
  }
});

const port = Number(process.env.PORT) || 3000;
const host = process.env.HOST || (process.env.RAILWAY_ENVIRONMENT_ID ? "0.0.0.0" : "127.0.0.1");
server.listen(port, host, () => console.log(`acsesuar_tjk__ http://${host}:${port}`));
