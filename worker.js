const headers = {
"Content-Type": "application/json",
"Access-Control-Allow-Origin": "*",
"Access-Control-Allow-Methods": "GET, POST, OPTIONS",
"Access-Control-Allow-Headers": "Content-Type, X-Admin-Secret, X-Employee-Token"
};
function reply(data, status = 200) {
return new Response(JSON.stringify(data), {
status,
headers
});
}
export default {
async fetch(request, env) {
if (request.method === "OPTIONS") {
return new Response(null, { headers });
}
const url = new URL(request.url);
const path = url.pathname;
try {
const isAdmin = () =>
!!env.ADMIN_SECRET &&
request.headers.get("X-Admin-Secret") === env.ADMIN_SECRET;
// PUBLIC SEO PAGES: approved product pages, sitemap and robots.txt.
// Only public product information is exposed. Stock, prices and customer data stay private.
const htmlEscape = value => String(value ?? "").replace(/[&<>"']/g, ch => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
}[ch]));
const pageHeaders = {
  "Content-Type": "text/html; charset=utf-8",
  "X-Content-Type-Options": "nosniff",
  "Cache-Control": "public, max-age=300"
};
if (request.method === "GET" && path === "/robots.txt") {
  const body = "User-agent: *\nAllow: /product/\nAllow: /sitemap.xml\nDisallow: /admin/\nDisallow: /employee/\nSitemap: " + url.origin + "/sitemap.xml\n";
  return new Response(body, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
if (request.method === "GET" && path === "/sitemap.xml") {
  const rows = await env.DB.prepare("SELECT barcode, created_at FROM products WHERE status = 'approved' ORDER BY id DESC").all();
  const urls = (rows.results || []).map(p => {
    const loc = htmlEscape(url.origin + "/product/" + encodeURIComponent(p.barcode));
    const lastmod = p.created_at ? "<lastmod>" + htmlEscape(String(p.created_at).slice(0, 10)) + "</lastmod>" : "";
    return "<url><loc>" + loc + "</loc>" + lastmod + "</url>";
  }).join("");
  const xml = '<?xml version="1.0" encoding="UTF-8"?>' +
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' + urls + "</urlset>";
  return new Response(xml, { headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=900" } });
}
if (request.method === "GET" && path === "/product-image") {
  const barcode = String(url.searchParams.get("barcode") || "").trim();
  if (!barcode) return new Response("Not found", { status: 404 });
  const p = await env.DB.prepare("SELECT image_data FROM products WHERE barcode = ? AND status = 'approved'").bind(barcode).first();
  const match = String(p?.image_data || "").match(/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/);
  if (!match) return new Response("Not found", { status: 404 });
  const bytes = Uint8Array.from(atob(match[2]), c => c.charCodeAt(0));
  return new Response(bytes, { headers: { "Content-Type": "image/" + match[1], "Cache-Control": "public, max-age=86400", "X-Content-Type-Options": "nosniff" } });
}
if (request.method === "GET" && path.startsWith("/product/")) {
  let barcode = "";
  try { barcode = decodeURIComponent(path.slice("/product/".length)).trim(); } catch (_) {}
  if (!barcode || barcode.length > 160) return new Response("Product not found", { status: 404, headers: pageHeaders });
  const p = await env.DB.prepare("SELECT name, category, composition, barcode, details, batch_number, expiry_date, image_data, sale_price FROM products WHERE barcode = ? AND status = 'approved'").bind(barcode).first();
  if (!p) {
    return new Response("<!doctype html><html lang='en'><meta charset='utf-8'><title>Product not found | Agro Science Animal Health</title><h1>Product not found</h1><p>This product is not currently verified as approved.</p></html>", { status: 404, headers: pageHeaders });
  }
  const title = String(p.name || "Veterinary Product") + " | Agro Science Animal Health";
  const description = [p.name, p.category, p.composition, p.details].filter(Boolean).join(" — ").slice(0, 300);
  const canonical = url.origin + "/product/" + encodeURIComponent(p.barcode);
  const imageUrl = p.image_data ? url.origin + "/product-image?barcode=" + encodeURIComponent(p.barcode) : "";
  const salePrice = Number(p.sale_price);
  const offers = Number.isFinite(salePrice) && salePrice > 0 ? {
    "@type": "Offer",
    "url": canonical,
    "price": salePrice.toFixed(2),
    "priceCurrency": "BDT"
  } : null;
  const schema = {
    "@context": "https://schema.org", "@type": "Product", "name": p.name || "",
    "description": description, "sku": p.barcode || "", "category": p.category || "",
    "brand": { "@type": "Brand", "name": "Agro Science Animal Health" },
    ...(imageUrl ? { "image": [imageUrl] } : {}),
    ...(offers ? { "offers": offers } : {})
  };
  const schemaText = JSON.stringify(schema).replace(/</g, "\\u003c");
  const imageHtml = imageUrl ? "<img class='product-image' src='" + htmlEscape(imageUrl) + "' alt='" + htmlEscape(p.name) + "'>" : "";
  const body = "<!doctype html><html lang='en'><head><meta charset='utf-8'>" +
    "<meta name='viewport' content='width=device-width,initial-scale=1'>" +
    "<title>" + htmlEscape(title) + "</title><meta name='description' content='" + htmlEscape(description) + "'>" +
    "<link rel='canonical' href='" + htmlEscape(canonical) + "'>" +
    "<meta property='og:type' content='product'><meta property='og:title' content='" + htmlEscape(title) + "'>" +
    "<meta property='og:description' content='" + htmlEscape(description) + "'>" +
    (imageUrl ? "<meta property='og:image' content='" + htmlEscape(imageUrl) + "'>" : "") +
    "<script type='application/ld+json'>" + schemaText + "</script>" +
    "<style>body{font:16px Arial,sans-serif;max-width:760px;margin:30px auto;padding:0 16px;color:#183b2a;line-height:1.6}header{background:#087a43;color:white;padding:18px;border-radius:10px}main{padding:18px;border:1px solid #dce7df;border-radius:10px;margin-top:16px}.product-image{max-width:260px;max-height:260px;object-fit:contain;display:block;margin:16px auto}.verified{color:#087a43;font-weight:bold}h1{font-size:25px}</style></head><body>" +
    "<header><strong>Agro Science Animal Health</strong><div>Veterinary Product Information &amp; Authenticity Verification</div></header>" +
    "<main><p class='verified'>✓ Approved product record</p><h1>" + htmlEscape(p.name) + "</h1>" + imageHtml +
    "<p><b>Category:</b> " + htmlEscape(p.category || "Not provided") + "</p>" +
    "<p><b>Composition:</b> " + htmlEscape(p.composition || "Not provided") + "</p>" +
    "<p><b>Barcode:</b> " + htmlEscape(p.barcode || "") + "</p>" +
    "<p><b>Batch Number:</b> " + htmlEscape(p.batch_number || "Not provided") + "</p>" +
    "<p><b>Expiry Date:</b> " + htmlEscape(p.expiry_date || "Not provided") + "</p>" +
    "<p><b>Details:</b> " + htmlEscape(p.details || "Not provided") + "</p>" +
    "<p><a href='" + htmlEscape(url.origin + "/verify?barcode=" + encodeURIComponent(p.barcode)) + "'>Open authenticity verification data</a></p></main></body></html>";
  return new Response(body, { headers: pageHeaders });
}
// PRODUCT VERIFICATION
if (request.method === "GET" && path === "/verify") {
const barcode = url.searchParams.get("barcode");
if (!barcode) {
return reply({ success: false, message: "Barcode required" }, 400);
}
const product = await env.DB.prepare(`
SELECT name, category, composition, barcode,
details, batch_number, expiry_date, image_data
FROM products
WHERE barcode = ? AND status = 'approved'
`).bind(barcode).first();
await env.DB.prepare(
"INSERT INTO scan_logs (barcode) VALUES (?)"
).bind(barcode).run();
return reply({
success: true,
genuine: !!product,
product: product || null
});
}
// SUBMIT PRODUCT REQUEST
if (request.method === "POST" && path === "/products/request") {
const data = await request.json();
if (!data.name || !data.category || !data.barcode) {
return reply({
success: false,
message: "Name, category and barcode required"
}, 400);
}
if (data.image_data) {
if (
typeof data.image_data !== "string" ||
!/^data:image\/(jpeg|png|webp);base64,/.test(data.image_data) ||
data.image_data.length > 200000
) {
return reply({
success: false,
message: "Invalid or oversized image"
}, 400);
}
}
const existing = await env.DB.prepare(
"SELECT id FROM products WHERE barcode = ?"
).bind(data.barcode).first();
if (existing) {
return reply({
success: false,
message: "Barcode already exists"
}, 409);
}
const pending = await env.DB.prepare(`
SELECT id FROM product_requests
WHERE status = 'pending'
`).all();
for (const item of pending.results) {
const oldRequest = await env.DB.prepare(
"SELECT request_data FROM product_requests WHERE id = ?"
).bind(item.id).first();
if (oldRequest) {
const oldData = JSON.parse(oldRequest.request_data);
if (oldData.barcode === data.barcode) {
return reply({
success: false,
message: "Barcode request already pending"
}, 409);
}
}
}
const result = await env.DB.prepare(`
INSERT INTO product_requests (request_type, request_data)
VALUES (?, ?)
`).bind("create", JSON.stringify(data)).run();
return reply({
success: true,
message: "Product request submitted",
request_id: result.meta.last_row_id
});
}
// ADMIN: VIEW PENDING REQUESTS
if (request.method === "GET" && path === "/admin/requests") {
if (!isAdmin()) {
return reply({ success: false, message: "Unauthorized" }, 401);
}
const result = await env.DB.prepare(`
SELECT * FROM product_requests
WHERE status = 'pending'
ORDER BY id DESC
`).all();
return reply({
success: true,
requests: result.results
});
}
// ADMIN: CREATE AN APPROVED PRODUCT DIRECTLY
if (request.method === "POST" && path === "/admin/products/create") {
if (!isAdmin()) return reply({ success: false, message: "Unauthorized" }, 401);
const data = await request.json();
const name = String(data.name || "").trim();
const category = String(data.category || "").trim();
const composition = String(data.composition || "").trim();
const details = String(data.details || "").trim();
const batchNumber = String(data.batch_number || "").trim();
const expiryDate = String(data.expiry_date || "").trim();
const packSize = String(data.pack_size || "").trim();
if (!name || !category) return reply({ success: false, message: "Product name and category required" }, 400);
if (data.image_data && (typeof data.image_data !== "string" || !/^data:image\/(jpeg|png|webp);base64,/.test(data.image_data) || data.image_data.length > 200000)) {
return reply({ success: false, message: "Product image must be JPG, PNG or WebP and under the upload limit. Please choose a smaller image." }, 400);
}
let barcode = "";
for (let attempt = 0; attempt < 5; attempt++) {
const random = crypto.getRandomValues(new Uint8Array(5));
const suffix = Array.from(random, b => b.toString(16).padStart(2, "0")).join("").toUpperCase();
barcode = "ASAH-" + Date.now().toString(36).toUpperCase() + "-" + suffix;
const exists = await env.DB.prepare("SELECT id FROM products WHERE barcode = ?").bind(barcode).first();
if (!exists) break;
barcode = "";
}
if (!barcode) return reply({ success: false, message: "Unique product code তৈরি করা যায়নি। আবার চেষ্টা করুন।" }, 500);
await env.DB.prepare(`
INSERT INTO products
(name, category, composition, barcode, details, batch_number, expiry_date, image_data, pack_size, status)
VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'approved')
`).bind(name, category, composition, barcode, details, batchNumber, expiryDate, data.image_data || null, packSize).run();
return reply({ success: true, message: "Product created and approved", barcode }, 201);
}
// ADMIN: VIEW APPROVED PRODUCTS
if (request.method === "GET" && path === "/admin/products") {
if (!isAdmin()) {
return reply({ success: false, message: "Unauthorized" }, 401);
}
const result = await env.DB.prepare(`
SELECT id, name, category, composition, barcode,
details, batch_number, expiry_date, image_data,
sale_price
FROM products
WHERE status = 'approved'
ORDER BY id DESC
`).all();
return reply({
success: true,
products: result.results
});
}
// ADMIN: UPDATE APPROVED PRODUCT EXPIRY DATE
if (request.method === "POST" && path === "/admin/products/update-expiry") {
if (!isAdmin()) return reply({ success: false, message: "Unauthorized" }, 401);
const data = await request.json();
const barcode = String(data.barcode || "").trim();
const expiryDate = String(data.expiry_date || "").trim();
if (!barcode) return reply({ success: false, message: "Barcode required" }, 400);
if (!/^\d{4}-\d{2}-\d{2}$/.test(expiryDate)) {
return reply({ success: false, message: "Expiry Date must use YYYY-MM-DD format" }, 400);
}
const parsedDate = new Date(expiryDate + "T00:00:00.000Z");
if (Number.isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== expiryDate) {
return reply({ success: false, message: "Valid calendar date required" }, 400);
}
const product = await env.DB.prepare(
"SELECT id FROM products WHERE barcode = ? AND status = 'approved'"
).bind(barcode).first();
if (!product) return reply({ success: false, message: "Approved product not found" }, 404);
await env.DB.prepare(
"UPDATE products SET expiry_date = ? WHERE id = ?"
).bind(expiryDate, product.id).run();
return reply({ success: true, message: "Product expiry date updated", barcode, expiry_date: expiryDate });
}
// ADMIN: APPROVE PRODUCT
if (request.method === "POST" && path === "/admin/approve") {
if (!isAdmin()) {
return reply({ success: false, message: "Unauthorized" }, 401);
}
const data = await request.json();
if (!data.request_id) {
return reply({ success: false, message: "Request ID required" }, 400);
}
const requestRow = await env.DB.prepare(`
SELECT * FROM product_requests
WHERE id = ? AND status = 'pending'
`).bind(data.request_id).first();
if (!requestRow) {
return reply({ success: false, message: "Pending request not found" }, 404);
}
const product = JSON.parse(requestRow.request_data);
const existing = await env.DB.prepare(
"SELECT id FROM products WHERE barcode = ?"
).bind(product.barcode).first();
if (existing) {
return reply({ success: false, message: "Barcode already exists" }, 409);
}
await env.DB.prepare(`
INSERT INTO products
(name, category, composition, barcode, details,
batch_number, expiry_date, image_data, pack_size, status)
VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'approved')
`).bind(
product.name,
product.category,
product.composition || "",
product.barcode,
product.details || "",
product.batch_number || "",
product.expiry_date || "",
product.image_data || null,
product.pack_size || product.pack || ""
).run();
await env.DB.prepare(`
UPDATE product_requests
SET status = 'approved'
WHERE id = ?
`).bind(data.request_id).run();
return reply({ success: true, message: "Product approved" });
}
// ADMIN: DELETE PENDING REQUEST
if (request.method === "POST" && path === "/admin/delete-request") {
if (!isAdmin()) {
return reply({ success: false, message: "Unauthorized" }, 401);
}
const data = await request.json();
if (!data.request_id) {
return reply({ success: false, message: "Request ID required" }, 400);
}
const result = await env.DB.prepare(`
DELETE FROM product_requests
WHERE id = ? AND status = 'pending'
`).bind(data.request_id).run();
return reply({
success: true,
deleted: !!result.meta.changes
});
}
// ADMIN: DELETE APPROVED PRODUCT
if (request.method === "POST" && path === "/admin/delete-product") {
if (!isAdmin()) {
return reply({ success: false, message: "Unauthorized" }, 401);
}
const data = await request.json();
if (!data.barcode) {
return reply({ success: false, message: "Barcode required" }, 400);
}
const product = await env.DB.prepare(
"SELECT id FROM products WHERE barcode = ?"
).bind(data.barcode).first();
if (!product) {
return reply({ success: false, message: "Product not found" }, 404);
}
// Archive instead of hard-delete: preserve invoice and stock history.
await env.DB.prepare(
"UPDATE products SET status = 'deleted' WHERE id = ?"
).bind(product.id).run();
return reply({ success: true, message: "Product archived; history preserved" });
}
// STOCK: VIEW ALL PRODUCTS AND STOCK
if (request.method === "GET" && path === "/admin/stock") {
if (!isAdmin()) {
return reply({ success: false, message: "Unauthorized" }, 401);
}
const result = await env.DB.prepare(`
SELECT
p.id AS product_id,
p.name,
p.category,
p.barcode,
COALESCE(s.quantity, 0) AS quantity,
COALESCE(s.unit, 'pcs') AS unit,
COALESCE(s.low_stock, 5) AS low_stock
FROM products p
LEFT JOIN stock_balances s ON s.product_id = p.id
WHERE p.status = 'approved'
ORDER BY p.name
`).all();
return reply({
success: true,
stock: result.results
});
}
// STOCK: ADD OR REDUCE
if (request.method === "POST" && path === "/admin/stock/update") {
if (!isAdmin()) {
return reply({ success: false, message: "Unauthorized" }, 401);
}
const data = await request.json();
const barcode = String(data.barcode || "").trim();
const type = data.movement_type;
const quantity = Number(data.quantity);
const unit = String(data.unit || "pcs").trim();
const note = String(data.note || "");
if (
!barcode ||
!["in", "out"].includes(type) ||
!Number.isFinite(quantity) ||
quantity <= 0 ||
!unit
) {
return reply({
success: false,
message: "Invalid stock information"
}, 400);
}
const product = await env.DB.prepare(`
SELECT id FROM products
WHERE barcode = ? AND status = 'approved'
`).bind(barcode).first();
if (!product) {
return reply({
success: false,
message: "Approved product not found"
}, 404);
}
if (type === "in") {
await env.DB.prepare(`
INSERT INTO stock_balances (product_id, quantity, unit)
VALUES (?, ?, ?)
ON CONFLICT(product_id) DO UPDATE SET
quantity = quantity + excluded.quantity,
unit = excluded.unit,
updated_at = CURRENT_TIMESTAMP
`).bind(product.id, quantity, unit).run();
} else {
const result = await env.DB.prepare(`
UPDATE stock_balances
SET quantity = quantity - ?,
updated_at = CURRENT_TIMESTAMP
WHERE product_id = ? AND quantity >= ?
`).bind(quantity, product.id, quantity).run();
if (!result.meta.changes) {
return reply({
success: false,
message: "Stock is insufficient"
}, 400);
}
}
await env.DB.prepare(`
INSERT INTO stock_movements
(product_id, movement_type, quantity, note)
VALUES (?, ?, ?, ?)
`).bind(product.id, type, quantity, note).run();
return reply({
success: true,
message: "Stock updated successfully"
});
}
// STOCK: VIEW HISTORY
if (request.method === "GET" && path === "/admin/stock/history") {
if (!isAdmin()) {
return reply({ success: false, message: "Unauthorized" }, 401);
}
const barcode = url.searchParams.get("barcode");
if (!barcode) {
return reply({ success: false, message: "Barcode required" }, 400);
}
const result = await env.DB.prepare(`
SELECT
m.movement_type,
m.quantity,
m.note,
m.created_at,
p.name,
p.barcode
FROM stock_movements m
JOIN products p ON p.id = m.product_id
WHERE p.barcode = ?
ORDER BY m.id DESC
`).bind(barcode).all();
return reply({
success: true,
history: result.results
});
}
// SALES: VIEW PRODUCTS AND CURRENT STOCK
if (request.method === "GET" && path === "/admin/sales/products") {
if (!isAdmin()) {
return reply({ success: false, message: "Unauthorized" }, 401);
}
const result = await env.DB.prepare(`
SELECT
p.id AS product_id,
p.name,
p.category,
p.barcode,
p.sale_price,
COALESCE(p.pack_size, '') AS pack_size,
COALESCE(s.quantity, 0) AS stock,
COALESCE(s.unit, 'pcs') AS unit
FROM products p
LEFT JOIN stock_balances s ON s.product_id = p.id
WHERE p.status = 'approved'
ORDER BY p.name
`).all();
return reply({
success: true,
products: result.results
});
}
// SALES: UPDATE PRODUCT SELLING PRICE
if (request.method === "POST" && path === "/admin/product/price") {
if (!isAdmin()) {
return reply({ success: false, message: "Unauthorized" }, 401);
}
const data = await request.json();
const barcode = String(data.barcode || "").trim();
const price = Number(data.sale_price);
if (!barcode || !Number.isFinite(price) || price < 0) {
return reply({
success: false,
message: "Valid barcode and price required"
}, 400);
}
const result = await env.DB.prepare(`
UPDATE products
SET sale_price = ?
WHERE barcode = ? AND status = 'approved'
`).bind(price, barcode).run();
if (!result.meta.changes) {
return reply({
success: false,
message: "Approved product not found"
}, 404);
}
return reply({
success: true,
message: "Selling price updated"
});
}
// SALES: CREATE SALE, REDUCE STOCK AND SAVE INVOICE ATOMICALLY
if (request.method === "POST" && path === "/admin/sales/create") {
if (!isAdmin()) return reply({ success: false, message: "Unauthorized" }, 401);
const data = await request.json();
if (!Array.isArray(data.items) || !data.items.length) return reply({ success: false, message: "At least one product is required" }, 400);
const customerName = String(data.customer_name || "").trim();
const customerPhone = String(data.customer_phone || "").trim();
const customerAddress = String(data.customer_address || "").trim();
const commission = Number(data.commission ?? data.discount ?? 0);
if (!Number.isFinite(commission) || commission < 0) return reply({ success: false, message: "Invalid commission" }, 400);
const quantities = new Map();
for (const item of data.items) {
const barcode = String(item.barcode || "").trim();
const quantity = Number(item.quantity);
if (!barcode || !Number.isFinite(quantity) || quantity <= 0) return reply({ success: false, message: "Invalid product or quantity" }, 400);
quantities.set(barcode, (quantities.get(barcode) || 0) + quantity);
}
const saleItems = [];
let subtotal = 0;
for (const [barcode, quantity] of quantities.entries()) {
const product = await env.DB.prepare(`
SELECT p.id, p.name, p.barcode, p.sale_price, COALESCE(p.pack_size, '') AS pack_size,
COALESCE(s.quantity, 0) AS stock, COALESCE(s.unit, 'pcs') AS unit
FROM products p LEFT JOIN stock_balances s ON s.product_id = p.id
WHERE p.barcode = ? AND p.status = 'approved'
`).bind(barcode).first();
if (!product) return reply({ success: false, message: "Product not found: " + barcode }, 404);
if (Number(product.sale_price) <= 0) return reply({ success: false, message: "Set selling price first: " + product.name }, 400);
if (Number(product.stock) < quantity) return reply({ success: false, message: "Insufficient stock: " + product.name }, 400);
const unitPrice = Number(product.sale_price);
const lineTotal = Math.round(quantity * unitPrice * 100) / 100;
subtotal = Math.round((subtotal + lineTotal) * 100) / 100;
saleItems.push({ product_id: product.id, product_name: product.name, barcode: product.barcode, quantity, unit: product.unit, pack_size: product.pack_size || "", unit_price: unitPrice, line_total: lineTotal });
}
if (commission > subtotal) return reply({ success: false, message: "Commission cannot exceed subtotal" }, 400);
const total = Math.round((subtotal - commission) * 100) / 100;
const invoiceNumber = "ASAH-" + Date.now() + "-" + Math.random().toString(36).slice(2, 7).toUpperCase();
// D1 batch is transactional. If any stock update fails, the deliberately
// invalid movement insert aborts the batch and rolls back the invoice.
const statements = [env.DB.prepare(`
INSERT INTO sales (invoice_number, customer_name, customer_phone, customer_address, subtotal, discount, commission, total)
VALUES (?, ?, ?, ?, ?, 0, ?, ?)
`).bind(invoiceNumber, customerName, customerPhone, customerAddress, subtotal, commission, total)];
for (const item of saleItems) {
statements.push(env.DB.prepare(`UPDATE stock_balances SET quantity = quantity - ?, updated_at = CURRENT_TIMESTAMP WHERE product_id = ? AND quantity >= ?`).bind(item.quantity, item.product_id, item.quantity));
statements.push(env.DB.prepare(`
INSERT INTO stock_movements (product_id, movement_type, quantity, note)
SELECT ?, 'out', ?, ? WHERE changes() = 1
UNION ALL SELECT NULL, 'out', ?, ? WHERE changes() = 0
`).bind(item.product_id, item.quantity, "Sale invoice " + invoiceNumber, item.quantity, "Sale invoice " + invoiceNumber));
statements.push(env.DB.prepare(`INSERT INTO sale_items (sale_id, product_id, product_name, barcode, quantity, unit, unit_price, line_total, pack_size) VALUES ((SELECT id FROM sales WHERE invoice_number = ?), ?, ?, ?, ?, ?, ?, ?, ?)`).bind(invoiceNumber, item.product_id, item.product_name, item.barcode, item.quantity, item.unit, item.unit_price, item.line_total, item.pack_size || ""));
}
let batchResult;
try { batchResult = await env.DB.batch(statements); }
catch (e) { return reply({ success: false, message: "Sale not completed; stock may have changed. Please refresh and retry. " + String(e.message || "") }, 409); }
const saleId = batchResult?.[0]?.meta?.last_row_id ?? null;
return reply({ success: true, message: "Sale completed", invoice_number: invoiceNumber, sale_id: saleId, subtotal, commission, total, items: saleItems });
}
// SALES: VIEW ALL INVOICES
if (request.method === "GET" && path === "/admin/sales") {
if (!isAdmin()) {
return reply({ success: false, message: "Unauthorized" }, 401);
}
const result = await env.DB.prepare(`
SELECT *
FROM sales
ORDER BY id DESC
LIMIT 200
`).all();
return reply({
success: true,
sales: result.results
});
}
// SALES: VIEW ONE INVOICE
if (request.method === "GET" && path === "/admin/sales/invoice") {
if (!isAdmin()) {
return reply({ success: false, message: "Unauthorized" }, 401);
}
const invoice = url.searchParams.get("invoice");
if (!invoice) {
return reply({
success: false,
message: "Invoice number required"
}, 400);
}
const sale = await env.DB.prepare(`
SELECT * FROM sales WHERE invoice_number = ?
`).bind(invoice).first();
if (!sale) {
return reply({
success: false,
message: "Invoice not found"
}, 404);
}
const items = await env.DB.prepare(`
SELECT * FROM sale_items
WHERE sale_id = ?
ORDER BY id
`).bind(sale.id).all();
return reply({
success: true,
invoice: sale,
items: items.results
});
}
// ADMIN: EXPIRY ALERTS (approved products only)
if (request.method === "GET" && path === "/admin/expiry") {
if (!isAdmin()) return reply({ success: false, message: "Unauthorized" }, 401);
const daysRaw = Number(url.searchParams.get("days") || 90);
const days = Number.isFinite(daysRaw) ? Math.max(0, Math.min(3650, Math.floor(daysRaw))) : 90;
const result = await env.DB.prepare(`
SELECT id, name, category, barcode, batch_number, expiry_date,
CAST(julianday(date(expiry_date)) - julianday(date('now')) AS INTEGER) AS days_remaining
FROM products
WHERE status = 'approved'
AND expiry_date IS NOT NULL AND TRIM(expiry_date) <> ''
AND date(expiry_date) IS NOT NULL
AND date(expiry_date) <= date('now', '+' || ? || ' days')
ORDER BY date(expiry_date) ASC, name ASC
`).bind(days).all();
const rows = result.results || [];
return reply({ success: true, days, expired_count: rows.filter(x => Number(x.days_remaining) < 0).length,
expiring_count: rows.filter(x => Number(x.days_remaining) >= 0).length, products: rows });
}
// ADMIN: SALES SUMMARY AND TOP PRODUCTS FOR A DATE RANGE
if (request.method === "GET" && path === "/admin/reports") {
if (!isAdmin()) return reply({ success: false, message: "Unauthorized" }, 401);
const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const from = String(url.searchParams.get("from") || "").trim();
const to = String(url.searchParams.get("to") || "").trim();
if ((from && !datePattern.test(from)) || (to && !datePattern.test(to)) || (from && to && from > to))
return reply({ success: false, message: "Valid date range required" }, 400);
const where = " WHERE date(created_at) >= COALESCE(NULLIF(?, ''), '0001-01-01') AND date(created_at) <= COALESCE(NULLIF(?, ''), '9999-12-31') ";
const summary = await env.DB.prepare(`
SELECT COUNT(*) AS invoice_count,
COALESCE(SUM(subtotal), 0) AS subtotal,
COALESCE(SUM(commission), 0) AS commission,
COALESCE(SUM(total), 0) AS total
FROM sales ${where}
`).bind(from, to).first();
const products = await env.DB.prepare(`
SELECT si.product_id, si.product_name, si.barcode,
COALESCE(SUM(si.quantity), 0) AS quantity,
COALESCE(SUM(si.line_total), 0) AS sales_amount
FROM sale_items si JOIN sales s ON s.id = si.sale_id
WHERE date(s.created_at) >= COALESCE(NULLIF(?, ''), '0001-01-01')
AND date(s.created_at) <= COALESCE(NULLIF(?, ''), '9999-12-31')
GROUP BY si.product_id, si.product_name, si.barcode
ORDER BY sales_amount DESC LIMIT 20
`).bind(from, to).all();
const daily = await env.DB.prepare(`
SELECT date(created_at) AS sale_date, COUNT(*) AS invoice_count,
COALESCE(SUM(total), 0) AS total
FROM sales ${where}
GROUP BY date(created_at) ORDER BY sale_date DESC LIMIT 60
`).bind(from, to).all();
return reply({ success: true, from, to, summary: summary || { invoice_count: 0, subtotal: 0, commission: 0, total: 0 },
top_products: products.results || [], daily: daily.results || [] });
}

// DEFAULT
// EMPLOYEE MANAGEMENT
if (request.method === "POST" && path === "/employee/login") {
const data = await request.json();
const username = String(data.username || "").trim();
const password = String(data.password || "");
if (!username || !password) return reply({ success: false, message: "Username and password required" }, 400);
const employee = await env.DB.prepare(
"SELECT id, employee_code, name, username, password_hash, role, COALESCE(status, 'active') AS status FROM employees WHERE username = ?"
).bind(username).first();
if (!employee || employee.status !== "active") return reply({ success: false, message: "Invalid login or inactive account" }, 401);
const [saltHex, storedHex] = String(employee.password_hash || "").split(":");
if (!saltHex || !storedHex) return reply({ success: false, message: "Account password data is invalid" }, 401);
const salt = Uint8Array.from(saltHex.match(/.{1,2}/g).map(x => parseInt(x, 16)));
const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", salt, iterations: 100000, hash: "SHA-256" }, key, 256);
const checkHex = Array.from(new Uint8Array(bits), b => b.toString(16).padStart(2, "0")).join("");
if (checkHex !== storedHex) return reply({ success: false, message: "Invalid login or inactive account" }, 401);
const tokenBytes = crypto.getRandomValues(new Uint8Array(32));
const token = Array.from(tokenBytes, b => b.toString(16).padStart(2, "0")).join("");
const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
await env.DB.prepare("INSERT INTO employee_sessions (employee_id, token, expires_at) VALUES (?, ?, ?)").bind(employee.id, token, expiresAt).run();
await env.DB.prepare("INSERT INTO employee_activity (employee_id, activity, details) VALUES (?, ?, ?)").bind(employee.id, "login", "Employee logged in").run();
return reply({ success: true, token, expires_at: expiresAt, employee: { id: employee.id, employee_code: employee.employee_code, name: employee.name, username: employee.username, role: employee.role } });
}
const getEmployee = async () => {
const token = request.headers.get("X-Employee-Token");
if (!token) return null;
return await env.DB.prepare(`SELECT e.id, e.employee_code, e.name, e.username, e.role
FROM employee_sessions s JOIN employees e ON e.id = s.employee_id
WHERE s.token = ? AND s.expires_at > ? AND e.status = 'active'`).bind(token, new Date().toISOString()).first();
};

// EMPLOYEE SALES: approved products and live stock; employee session required
if (request.method === "GET" && path === "/employee/sales/products") {
const employee = await getEmployee();
if (!employee) return reply({ success: false, message: "Unauthorized" }, 401);
const result = await env.DB.prepare(`
SELECT p.id AS product_id, p.name, p.category, p.barcode, p.sale_price,
COALESCE(p.pack_size, '') AS pack_size,
COALESCE(s.quantity, 0) AS stock,
COALESCE(s.unit, 'pcs') AS unit
FROM products p
LEFT JOIN stock_balances s ON s.product_id = p.id
WHERE p.status = 'approved' AND COALESCE(p.sale_price, 0) > 0
ORDER BY p.name
`).all();
return reply({ success: true, products: result.results || [] });
}
// EMPLOYEE SALES: create invoice, atomically reduce stock, and log employee attribution
if (request.method === "POST" && path === "/employee/sales/create") {
const employee = await getEmployee();
if (!employee) return reply({ success: false, message: "Unauthorized" }, 401);
const data = await request.json();
if (!Array.isArray(data.items) || !data.items.length) return reply({ success: false, message: "At least one product is required" }, 400);
const customerName = String(data.customer_name || "").trim();
const customerPhone = String(data.customer_phone || "").trim();
const customerAddress = String(data.customer_address || "").trim();
const discount = Number(data.discount ?? 0);
if (!Number.isFinite(discount) || discount < 0) return reply({ success: false, message: "Invalid discount" }, 400);
const quantities = new Map();
for (const item of data.items) {
const barcode = String(item.barcode || "").trim();
const quantity = Number(item.quantity);
if (!barcode || !Number.isFinite(quantity) || quantity <= 0) return reply({ success: false, message: "Invalid product or quantity" }, 400);
quantities.set(barcode, (quantities.get(barcode) || 0) + quantity);
}
const saleItems = [];
let subtotal = 0;
for (const [barcode, quantity] of quantities.entries()) {
const product = await env.DB.prepare(`
SELECT p.id, p.name, p.barcode, p.sale_price,
COALESCE(p.pack_size, '') AS pack_size,
COALESCE(s.quantity, 0) AS stock,
COALESCE(s.unit, 'pcs') AS unit
FROM products p LEFT JOIN stock_balances s ON s.product_id = p.id
WHERE p.barcode = ? AND p.status = 'approved'
`).bind(barcode).first();
if (!product) return reply({ success: false, message: "Product not found: " + barcode }, 404);
if (Number(product.sale_price) <= 0) return reply({ success: false, message: "Selling price not set: " + product.name }, 400);
if (Number(product.stock) < quantity) return reply({ success: false, message: "Insufficient stock: " + product.name }, 400);
const unitPrice = Number(product.sale_price);
const lineTotal = Math.round(quantity * unitPrice * 100) / 100;
subtotal = Math.round((subtotal + lineTotal) * 100) / 100;
saleItems.push({ product_id: product.id, product_name: product.name, barcode: product.barcode, quantity, unit: product.unit, pack_size: product.pack_size || "", unit_price: unitPrice, line_total: lineTotal });
}
if (discount > subtotal) return reply({ success: false, message: "Discount cannot exceed subtotal" }, 400);
const total = Math.round((subtotal - discount) * 100) / 100;
const invoiceNumber = "ASAH-" + Date.now() + "-" + Math.random().toString(36).slice(2, 7).toUpperCase();
// Reserve stock with conditional atomic updates before creating the invoice.
 // Each UPDATE succeeds only if the current stock is still sufficient.
 const reservationStatements = saleItems.map(item =>
  env.DB.prepare("UPDATE stock_balances SET quantity = quantity - ?, updated_at = CURRENT_TIMESTAMP WHERE product_id = ? AND quantity >= ?")
   .bind(item.quantity, item.product_id, item.quantity)
 );
 let reservations = [];
 try {
  reservations = await env.DB.batch(reservationStatements);
 } catch (error) {
  return reply({ success: false, message: "Stock reservation failed. Refresh stock and retry." }, 409);
 }
 const reservedItems = saleItems.filter((item, index) =>
  Number(reservations[index]?.meta?.changes || 0) > 0
 );
 if (reservedItems.length !== saleItems.length) {
  // Restore any items reserved by this request; no invoice has been created.
  try {
   const rollback = reservedItems.map(item =>
    env.DB.prepare("UPDATE stock_balances SET quantity = quantity + ?, updated_at = CURRENT_TIMESTAMP WHERE product_id = ?")
     .bind(item.quantity, item.product_id)
   );
   if (rollback.length) await env.DB.batch(rollback);
  } catch (rollbackError) {
   return reply({ success: false, message: "Stock conflict detected and automatic stock restoration needs admin review. Do not retry this invoice until stock is checked." }, 500);
  }
  return reply({ success: false, message: "Stock changed or is insufficient for one or more products. Refresh products and try again." }, 409);
 }

 // Stock is reserved. Create invoice, invoice lines and stock movement records together.
 const statements = [env.DB.prepare(`
 INSERT INTO sales (invoice_number, customer_name, customer_phone, customer_address, subtotal, discount, commission, total)
 VALUES (?, ?, ?, ?, ?, ?, 0, ?)
 `).bind(invoiceNumber, customerName, customerPhone, customerAddress, subtotal, discount, total)];
 for (const item of saleItems) {
  statements.push(env.DB.prepare("INSERT INTO stock_movements (product_id, movement_type, quantity, note) VALUES (?, 'out', ?, ?)")
   .bind(item.product_id, item.quantity, "Employee sale " + invoiceNumber));
  statements.push(env.DB.prepare("INSERT INTO sale_items (sale_id, product_id, product_name, barcode, quantity, unit, unit_price, line_total, pack_size) VALUES ((SELECT id FROM sales WHERE invoice_number = ?), ?, ?, ?, ?, ?, ?, ?, ?)")
   .bind(invoiceNumber, item.product_id, item.product_name, item.barcode, item.quantity, item.unit, item.unit_price, item.line_total, item.pack_size || ""));
 }
 let batchResult;
 try {
  batchResult = await env.DB.batch(statements);
 } catch (error) {
  // Invoice creation failed; return the reserved stock.
  try {
   await env.DB.batch(saleItems.map(item =>
    env.DB.prepare("UPDATE stock_balances SET quantity = quantity + ?, updated_at = CURRENT_TIMESTAMP WHERE product_id = ?")
     .bind(item.quantity, item.product_id)
   ));
  } catch (rollbackError) {
   return reply({ success: false, message: "Invoice creation failed and automatic stock restoration needs admin review. Do not retry until stock is checked." }, 500);
  }
  return reply({ success: false, message: "Invoice could not be created. Reserved stock was restored; please retry." }, 409);
 }
// Activity logging is secondary: a logging failure must not turn a completed sale into an apparent failure.
try {
await env.DB.prepare("INSERT INTO employee_activity (employee_id, activity, details) VALUES (?, ?, ?)").bind(employee.id, "sale", "Created invoice " + invoiceNumber + " · Total " + total).run();
} catch (_) {}
return reply({ success: true, message: "Sale completed", invoice_number: invoiceNumber, sale_id: batchResult?.[0]?.meta?.last_row_id ?? null, subtotal, discount, total, items: saleItems });
}

if (request.method === "GET" && path === "/employee/me") {
const employee = await getEmployee();
if (!employee) return reply({ success: false, message: "Unauthorized" }, 401);
return reply({ success: true, employee });
}
if (request.method === "POST" && path === "/employee/logout") {
const token = request.headers.get("X-Employee-Token");
if (token) {
const employee = await getEmployee();
await env.DB.prepare("DELETE FROM employee_sessions WHERE token = ?").bind(token).run();
if (employee) await env.DB.prepare("INSERT INTO employee_activity (employee_id, activity, details) VALUES (?, ?, ?)").bind(employee.id, "logout", "Employee logged out").run();
}
return reply({ success: true, message: "Logged out" });
}
if (request.method === "POST" && path === "/employee/products/request") {
const employee = await getEmployee();
if (!employee) return reply({ success: false, message: "Unauthorized" }, 401);
const data = await request.json();
if (!data.name || !data.category || !data.barcode) return reply({ success: false, message: "Name, category and barcode required" }, 400);
if (data.image_data && (typeof data.image_data !== "string" || !/^data:image\/(jpeg|png|webp);base64,/.test(data.image_data) || data.image_data.length > 200000)) {
return reply({ success: false, message: "Invalid or oversized image" }, 400);
}
const requestData = { ...data, submitted_by_employee_id: employee.id, submitted_by_employee_code: employee.employee_code, submitted_by_employee_name: employee.name };
const result = await env.DB.prepare("INSERT INTO product_requests (request_type, request_data) VALUES (?, ?)").bind("create", JSON.stringify(requestData)).run();
await env.DB.prepare("INSERT INTO employee_activity (employee_id, activity, details) VALUES (?, ?, ?)").bind(employee.id, "product_request", `Submitted product request ${data.barcode}`).run();
return reply({ success: true, message: "Product request submitted for admin approval", request_id: result.meta?.last_row_id ?? null, status: "pending" }, 201);
}
if (request.method === "GET" && path === "/employee/activity") {
const employee = await getEmployee();
if (!employee) return reply({ success: false, message: "Unauthorized" }, 401);
const rows = await env.DB.prepare("SELECT activity, details, created_at FROM employee_activity WHERE employee_id = ? ORDER BY id DESC LIMIT 100").bind(employee.id).all();
return reply({ success: true, activities: rows.results || [] });
}
if (request.method === "GET" && path === "/admin/employees") {
if (!isAdmin()) return reply({ success: false, message: "Unauthorized" }, 401);
const rows = await env.DB.prepare("SELECT id, employee_code, name, username, role, status, created_at FROM employees ORDER BY id DESC").all();
return reply({ success: true, employees: rows.results || [] });
}
if (request.method === "POST" && path === "/admin/employees") {
if (!isAdmin()) return reply({ success: false, message: "Unauthorized" }, 401);
const data = await request.json();
const name = String(data.name || "").trim();
const username = String(data.username || "").trim();
const email = `${username.toLowerCase()}@employee.agroscience.local`;
const password = String(data.password || "");
if (!name || !username || password.length < 8) return reply({ success: false, message: "Name, username and password (minimum 8 characters) required" }, 400);
const salt = crypto.getRandomValues(new Uint8Array(16));
const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", salt, iterations: 100000, hash: "SHA-256" }, key, 256);
const hex = bytes => Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
const passwordHash = `${hex(salt)}:${hex(new Uint8Array(bits))}`;
const next = await env.DB.prepare("SELECT COALESCE(MAX(id), 0) + 1 AS next_id FROM employees").first();
const employeeCode = `ASAH-EMP-${String(next.next_id).padStart(4, "0")}`;
try {
const result = await env.DB.prepare("INSERT INTO employees (employee_code, name, email, username, password_hash, role, status) VALUES (?, ?, ?, ?, ?, 'employee', 'active')").bind(employeeCode, name, email, username, passwordHash).run();
return reply({ success: true, message: "Employee created", employee: { id: result.meta?.last_row_id ?? null, employee_code: employeeCode, name, username, role: "employee", status: "active" } }, 201);
} catch (error) {
return reply({ success: false, message: "Username already exists or employee could not be created" }, 409);
}
}
if (request.method === "POST" && path === "/admin/employees/update") {
if (!isAdmin()) return reply({ success: false, message: "Unauthorized" }, 401);
const data = await request.json();
const id = Number(data.id);
if (!Number.isInteger(id) || id <= 0) return reply({ success: false, message: "Valid employee ID required" }, 400);
const employee = await env.DB.prepare("SELECT id FROM employees WHERE id = ?").bind(id).first();
if (!employee) return reply({ success: false, message: "Employee not found" }, 404);
if (data.name !== undefined || data.username !== undefined || data.status !== undefined) {
const updatedUsername = data.username === undefined ? null : String(data.username).trim();
const updatedEmail = updatedUsername === null ? null : `${updatedUsername.toLowerCase()}@employee.agroscience.local`;
await env.DB.prepare("UPDATE employees SET name = COALESCE(?, name), username = COALESCE(?, username), email = COALESCE(?, email), status = COALESCE(?, status) WHERE id = ?")
.bind(data.name === undefined ? null : String(data.name).trim(), updatedUsername, updatedEmail, data.status === undefined ? null : (data.status === "inactive" ? "inactive" : "active"), id).run();
}
if (data.password) {
if (String(data.password).length < 8) return reply({ success: false, message: "Password must be at least 8 characters" }, 400);
const salt = crypto.getRandomValues(new Uint8Array(16));
const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(String(data.password)), "PBKDF2", false, ["deriveBits"]);
const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", salt, iterations: 100000, hash: "SHA-256" }, key, 256);
const hex = bytes => Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
await env.DB.prepare("UPDATE employees SET password_hash = ? WHERE id = ?").bind(`${hex(salt)}:${hex(new Uint8Array(bits))}`, id).run();
await env.DB.prepare("DELETE FROM employee_sessions WHERE employee_id = ?").bind(id).run();
}
return reply({ success: true, message: "Employee updated" });
}
if (request.method === "POST" && path === "/admin/employees/delete") {
if (!isAdmin()) return reply({ success: false, message: "Unauthorized" }, 401);
const data = await request.json();
const id = Number(data.id);
if (!Number.isInteger(id) || id <= 0) return reply({ success: false, message: "Valid employee ID required" }, 400);
await env.DB.batch([
env.DB.prepare("DELETE FROM employee_sessions WHERE employee_id = ?").bind(id),
env.DB.prepare("DELETE FROM employee_activity WHERE employee_id = ?").bind(id),
env.DB.prepare("DELETE FROM employees WHERE id = ?").bind(id)
]);
return reply({ success: true, message: "Employee deleted" });
}
if (request.method === "GET" && path === "/admin/employees/activity") {
if (!isAdmin()) return reply({ success: false, message: "Unauthorized" }, 401);
const rows = await env.DB.prepare(`SELECT a.id, a.activity, a.details, a.created_at, e.employee_code, e.name
FROM employee_activity a JOIN employees e ON e.id = a.employee_id ORDER BY a.id DESC LIMIT 300`).all();
return reply({ success: true, activities: rows.results || [] });
}
if (request.method === "GET" && path === "/") {
const verificationTag = '<meta name="google-site-verification" content="gNRRjD4Tdg9u59y4kfaHYNNlXHDKfbZZ34pel_jvvdM" />';
const body = "<!doctype html><html lang='en'><head><meta charset='utf-8'><meta name='viewport' content='width=device-width,initial-scale=1'>" + verificationTag + "<title>Agro Science Animal Health</title><meta name='description' content='Agro Science Animal Health veterinary product information and authenticity verification'></head><body><h1>Agro Science Animal Health</h1><p>Product information and authenticity verification service.</p><p>Product, Stock, Sales, Employee, Expiry and Public Product SEO API is running.</p></body></html>";
return new Response(body, { headers: pageHeaders });
}
return reply({
success: false,
message: "API route not found"
}, 404);
} catch (error) {
return reply({
success: false,
message: "Server error. Check Worker logs and database schema."
}, 500);
}
}
};