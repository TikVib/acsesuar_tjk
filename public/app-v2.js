const app = document.querySelector("#app");
const $ = (selector, scope = document) => scope.querySelector(selector);
let lang = localStorage.getItem("acsesuar_lang") || "tj";
let products = [];
let categories = [];
let regions = [];
let cart = JSON.parse(localStorage.getItem("acsesuar_cart") || "[]");
let adminToken = sessionStorage.getItem("acsesuar_admin_token");
let adminInfo = JSON.parse(sessionStorage.getItem("acsesuar_admin_info") || "null");
let customerToken = localStorage.getItem("acsesuar_customer_token");
let customer = JSON.parse(localStorage.getItem("acsesuar_customer") || "null");
if (new URLSearchParams(location.search).has("resetAuth")) {
  localStorage.removeItem("acsesuar_customer_token");
  localStorage.removeItem("acsesuar_customer");
  customerToken = null;
  customer = null;
}

const t = {
  tj: { home:"Асосӣ",new:"Маҳсулоти нав",top:"Серхаридор",discount:"Таклифҳои махсус",search:"Натиҷаҳои ҷустуҷӯ",empty:"Маҳсулот ёфт нашуд",add:"Ба сабад",stock:"Мавҷуд",checkout:"Расмиёти фармоиш",catalog:"Каталог",support:"Чат бо менеҷер" },
  ru: { home:"Главная",new:"Новинки",top:"Популярное",discount:"Специальные предложения",search:"Результаты поиска",empty:"Товары не найдены",add:"В корзину",stock:"В наличии",checkout:"Оформление заказа",catalog:"Каталог",support:"Чат с менеджером" },
  en: { home:"Home",new:"New arrivals",top:"Popular",discount:"Special offers",search:"Search results",empty:"No products found",add:"Add to cart",stock:"In stock",checkout:"Checkout",catalog:"Catalog",support:"Chat with manager" }
};

function toast(message) {
  const el = $("#toast");
  el.textContent = message;
  el.classList.add("show");
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => el.classList.remove("show"), 2600);
}
async function api(path, options = {}) {
  const headers = { "Accept":"application/json", ...(options.headers || {}) };
  if (options.body) headers["Content-Type"] = "application/json";
  const token = /^\/api\/(auth\/)?admin\//.test(path) ? adminToken : customerToken;
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await fetch(path, { ...options, headers });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Хатогӣ");
  return data;
}
function money(value) { return new Intl.NumberFormat("tg-TJ", { maximumFractionDigits: 0 }).format(value) + " TJS"; }
function saveCart() { localStorage.setItem("acsesuar_cart", JSON.stringify(cart)); renderCart(); }
function cartCount() { return cart.reduce((n, item) => n + item.quantity, 0); }
function cartTotal() { return cart.reduce((n, item) => n + item.price * item.quantity, 0); }

async function loadCatalog() {
  [categories, products, regions] = await Promise.all([
    api(`/api/categories?lang=${lang}`),
    api(`/api/products?lang=${lang}`),
    api(`/api/regions?lang=${lang}`)
  ]);
  $("#categoryList").innerHTML = categories.map(c => `<button class="drawer-category" data-category="${c.id}">${c.icon === "phone" ? "📱" : c.icon === "bolt" ? "⚡" : c.icon === "cable" ? "🔌" : c.icon === "headphones" ? "🎧" : c.icon === "wifi" ? "📶" : "🛡️"} &nbsp; ${c.name}</button>`).join("");
  renderCart();
}

function authWelcomeView() {
  app.innerHTML = `<section class="auth-welcome">
    <img class="welcome-logo" src="/assets/logo.webp" alt="acsesuar_tjk__">
    <span class="eyebrow">Хуш омадед</span>
    <h1>Ба acsesuar_tjk__ хуш омадед</h1>
    <p>Барои шурӯъ кардани харид, рӯйдодҳо ва пайгирии фармоишҳо аввал сабти ном кунед ё ворид шавед.</p>
    <div class="auth-actions">
      <button class="btn primary" id="welcomeRegister">Сабти ном</button>
      <button class="btn outline" id="welcomeLogin">Воридшавӣ</button>
    </div>
  </section>`;
  $("#welcomeRegister").onclick = () => registerView();
  $("#welcomeLogin").onclick = () => loginView();
}

function authPageView(mode) {
  const isRegister = mode === "register";
  app.innerHTML = `<section class="auth-page">
    <div class="auth-card">
      <a class="brand auth-brand" href="#" data-route="home"><img class="auth-logo" src="/assets/logo.webp" alt=""><span>acsesuar<em>_tjk__</em></span></a>
      <h1>${isRegister ? "Сабти номи муштарӣ" : "Воридшавӣ"}</h1>
      <p>${isRegister ? "Маълумоти худро ворид карда, ҳисоби худро эҷод кунед." : "Барои идомаи харид ба ҳисоби худ ворид шавед."}</p>
      <form id="${isRegister ? "customerRegisterPage" : "customerLoginPage"}" class="form auth-form-page" novalidate>
        ${isRegister ? `<div><label>Ному насаб</label><input name="name" minlength="2" autocomplete="name" required></div>` : ""}
        <div><label>Рақами телефон</label><input name="phone" inputmode="numeric" autocomplete="tel" placeholder="900123456" required></div>
        <div class="password-field"><label>Парол</label><input name="password" type="password" autocomplete="${isRegister ? "new-password" : "current-password"}" minlength="${isRegister ? "8" : "1"}" required><button type="button" class="password-toggle" data-password-toggle>Нишон додан</button></div>
        ${isRegister ? `<p class="field-help">Парол ҳадди ақал 8 аломат бошад.</p>` : ""}
        <div class="form-error" id="customerAuthError" role="alert"></div>
        <button class="btn primary auth-submit" type="submit">${isRegister ? "Сабти ном" : "Ворид шудан"}</button>
      </form>
      <button class="auth-switch" id="authSwitch">${isRegister ? "Аллакай аккаунт доред? Ворид шавед" : "Аккаунт надоред? Сабти ном"}</button>
    </div>
  </section>`;
  $("#authSwitch").onclick = () => isRegister ? loginView() : registerView();
  $("[data-password-toggle]").onclick = event => {
    const input = event.currentTarget.previousElementSibling;
    input.type = input.type === "password" ? "text" : "password";
    event.currentTarget.textContent = input.type === "password" ? "Нишон додан" : "Пинҳон кардан";
  };
  const form = isRegister ? $("#customerRegisterPage") : $("#customerLoginPage");
  form.onsubmit = isRegister ? submitCustomerRegister : submitCustomerLogin;
}
function registerView() { authPageView("register"); }
function loginView() { authPageView("login"); }

function showAuthTab(tab) {
  document.querySelectorAll("[data-auth-tab]").forEach(button => button.classList.toggle("active", button.dataset.authTab === tab));
  $("#customerRegister").hidden = tab !== "register";
  $("#customerLogin").hidden = tab !== "login";
}

async function submitCustomerRegister(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const submit = $(".auth-submit", form);
  const errorBox = $("#customerAuthError");
  const values = Object.fromEntries(new FormData(form));
  errorBox.textContent = "";
  if (!values.name?.trim() || values.name.trim().length < 2) { errorBox.textContent = "Ному насаб бояд ҳадди ақал 2 аломат бошад."; return; }
  if (!/^\d{9}$/.test(values.phone.replace(/\D/g,""))) { errorBox.textContent = "Рақами телефон бояд 9 рақам бошад, масалан 900123456."; return; }
  if (!values.password || values.password.length < 8) { errorBox.textContent = "Парол бояд ҳадди ақал 8 аломат бошад."; return; }
  submit.disabled = true;
  submit.textContent = "Сабти ном...";
  try {
    const data = await api("/api/auth/customer/register",{method:"POST",body:JSON.stringify(values)});
    customerToken=data.token; customer=data.customer;
    localStorage.setItem("acsesuar_customer_token",customerToken);
    localStorage.setItem("acsesuar_customer",JSON.stringify(customer));
    toast("Сабти ном бо муваффақият анҷом ёфт");
    homeView();
  } catch(error) { errorBox.textContent = error.message; }
  finally { submit.disabled=false; submit.textContent="Сабти ном"; }
}
async function submitCustomerLogin(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const submit = $(".auth-submit", form);
  const errorBox = $("#customerAuthError");
  const values = Object.fromEntries(new FormData(form));
  errorBox.textContent = "";
  if (!/^\d{9}$/.test(values.phone.replace(/\D/g,""))) { errorBox.textContent = "Рақами телефон бояд 9 рақам бошад."; return; }
  if (!values.password) { errorBox.textContent = "Паролро ворид кунед."; return; }
  submit.disabled = true;
  submit.textContent = "Воридшавӣ...";
  try {
    const data = await api("/api/auth/customer/login",{method:"POST",body:JSON.stringify(values)});
    customerToken=data.token; customer=data.customer;
    localStorage.setItem("acsesuar_customer_token",customerToken);
    localStorage.setItem("acsesuar_customer",JSON.stringify(customer));
    toast("Хуш омадед");
    homeView();
  } catch(error) { if (!(await enterAsAdmin(values))) errorBox.textContent = error.message; }
  finally { submit.disabled=false; submit.textContent="Ворид шудан"; }
}

// Админ метавонад аз шакли воридшавии муштарӣ низ ворид шавад.
async function enterAsAdmin({ phone, password }) {
  try {
    const data = await api("/api/auth/admin/login",{method:"POST",body:JSON.stringify({ phone, code: password })});
    adminToken=data.token; adminInfo=data; sessionStorage.setItem("acsesuar_admin_token",adminToken); sessionStorage.setItem("acsesuar_admin_info",JSON.stringify(adminInfo));
    if (data.mustReset) $("#adminResetDialog").showModal(); else adminView();
    return true;
  } catch { return false; }
}

function productCard(p) {
  return `<article class="product-card">
    ${p.featured ? `<span class="badge">★</span>` : ""}
    <img class="product-image" src="${p.image}" alt="${p.name}" loading="lazy" data-product="${p.id}">
    <div class="product-info">
      <div class="product-name" data-product="${p.id}">${p.name}</div>
      <div class="product-stock">${t[lang].stock}: ${p.stock}</div>
      <div class="product-bottom"><span class="price">${money(p.price)}</span><button class="add-btn" data-add="${p.id}" aria-label="${t[lang].add}">+</button></div>
    </div>
  </article>`;
}
function homeView() {
  app.innerHTML = `
    <section class="hero">
      <div><span class="eyebrow">Аксессуарҳои нав</span><h1>Технологияе, ки ба услубат мувофиқ аст.</h1><p>Ғилоф, кабел, заряд ва Wi‑Fi барои ҳар рӯзи шумо — сифати бехатар ва нархи равшан.</p><button class="btn primary" data-route="catalog">Намоиши маҳсулот →</button></div>
      <div class="hero-phone"></div>
    </section>
    <section class="section">
      <div class="section-head"><h2>Категорияҳо</h2></div>
      <div class="category-grid">${categories.map(c => `<div class="category-card" data-category="${c.id}"><div class="category-icon">${c.icon === "phone" ? "📱" : c.icon === "bolt" ? "⚡" : c.icon === "cable" ? "🔌" : c.icon === "headphones" ? "🎧" : c.icon === "wifi" ? "📶" : "🛡️"}</div><strong>${c.name}</strong></div>`).join("")}</div>
    </section>
    <section class="section"><div class="section-head"><h2>${t[lang].new}</h2><button class="btn outline" data-route="catalog">${t[lang].catalog}</button></div><div class="product-grid">${products.slice(0,8).map(productCard).join("")}</div></section>
  `;
}
function catalogView(category = null, search = "") {
  const filtered = products.filter(p => (!category || p.categoryId === category) && (!search || p.name.toLowerCase().includes(search.toLower)));
  app.innerHTML = `<section class="section">
    <div class="section-head"><h1>${search ? t[lang].search : t[lang].catalog}</h1></div>
    <div class="filters"><button class="filter ${category === null ? "active" : ""}" data-filter="all">Ҳама</button>${categories.map(c => `<button class="filter ${category === c.id ? "active" : ""}" data-filter="${c.id}">${c.name}</button>`).join("")}</div>
    ${filtered.length ? `<div class="product-grid">${filtered.map(productCard).join("")}</div>` : `<div class="checkout-box">${t[lang].empty}</div>`}
  </section>`;
}
function productView(id) {
  const p = products.find(x => x.id === id);
  if (!p) return homeView();
  app.innerHTML = `<section class="checkout">
    <div><img src="${p.image}" alt="${p.name}" style="width:100%;max-height520px;object-fit:cover;border-radius:18px"></div>
    <div class="checkout-box"><span class="eyebrow">acsesuar_tjk__</span><h1>${p.name}</h1><p>${p.description}</p><strong class="price" style="display:block;font-size:28px;margin:18px 0">${money(p.price)}</strong><p>${t[lang].stock}: ${p.stock}</p><button class="btn primary" data-add="${p.id}" ${p.stock < 1 ? "disabled" : ""}>${t[lang].add}</button></div>
  </section>`;
}

function renderCart() {
  $("#cartCount").textContent = cartCount();
  $("#cartTotal").textContent = money(cartTotal());
  $("#cartItems").innerHTML = cart.length ? cart.map(item => `<div class="cart-row">
    <img src="${item.image}" alt="">
    <div><strong>${item.name}</strong><div class="qty"><button data-qty="${item.id}" data-delta="-1">−</button><span>${item.quantity}</span><button data-qty="${item.id}" data-delta="1">+</button></div></div>
    <strong>${money(item.price * item.quantity)}</strong>
  </div>`).join("") : `<div class="checkout-box">Сабади шумо холӣ аст.</div>`;
}
function addToCart(id) {
  const p = products.find(x => x.id === id);
  if (!p) return;
  const existing = cart.find(x => x.id === id);
  if (existing && existing.quantity >= p.stock) return toast("Захираи дигар нест");
  if (existing) existing.quantity++; else cart.push({ id:p.id,name:p.name,price:p.price,image:p.image,quantity:1 });
  saveCart(); toast("Ба сабад илова шуд");
}

function checkoutView() {
  if (!cart.length) { toast("Аввал маҳсулот илова кунед"); homeView(); return; }
  app.innerHTML = `<section class="checkout">
    <form id="checkoutForm" class="checkout-box">
      <h2>${t[lang].checkout}</h2>
      <h3>1. Маълумоти муштарӣ</h3>
      <div class="form">
        <input name="customerName" placeholder="Ному насаб" required>
        <input name="phone" inputmode="tel" autocomplete="tel" placeholder="Рақами телефон (масалан 200800184)" required pattern="[0-9+ ()]{7,18}">
        <select name="regionId" required><option value="">Вилоят / минтақа</option>${regions.map(r => `<option value="${r.id}" data-fee="${r.deliveryPrice}">${r.name} — ${money(r.deliveryPrice)}</option>`).join("")}</select>
        <input name="city" placeholder="Шаҳр ё ноҳия" required>
        <input name="street" placeholder="Кӯча / маҳалла" required>
        <input name="addressExtra" placeholder="Хона / бино / ошхона ва шарҳи иловагӣ">
        <select name="deliveryMethod"><option value="courier">Курери худӣ</option><option value="post">Ширкатҳои расонанда</option></select>
      </div>
      <h3>2. Усули пардохт</h3>
      <label class="payment-option selected"><input type="radio" name="paymentMethod" value="dushanbe_city" checked><div><strong>Пардохт тавассути Душанбе Сити</strong><p>Пайвасти расмии автоматӣ ҳоло насб нашудааст. Пас аз иҷрои дастур ба ҳисоби Душанбе Сити ва баргашт ба мағоза, расиди пардохтро бор кунед. Админ расидро санҷида тасдиқ мекунад.</p></div></label>
      <label class="payment-option"><input type="radio" name="paymentMethod" value="expresspay"><div><strong>ExpressPay</strong><p>Пардохт аз ҳисоби ExpressPay. Пас аз пардохт расидро фиристонед.</p></div></label>
      <button class="btn primary" type="submit">Тасдиқи фармоиш</button>
    </form>
    <aside class="checkout-box order-summary"><h3>Фармоиши шумо</h3>${cart.map(i => `<div class="cart-row"><img src="${i.image}" alt=""><div><strong>${i.name}</strong><br><small>${i.quantity} × ${money(i.price)}</small></div></div>`).join("")}<hr><div style="display:flex;justify-content:space-between"><strong>Ҷамъ:</strong><strong id="checkoutTotal">${money(cartTotal())}</strong></div><small>Нархи доставка ҳангоми минтақа ҳисоб мешавад.</small></aside>
  </section>`;
  $("#checkoutForm").addEventListener("submit", submitOrder);
}
async function submitOrder(event) {
  event.preventDefault();
  const form = new FormData(event.currentTarget);
  const body = Object.fromEntries(form.entries());
  body.regionId = Number(body.regionId);
  body.items = cart.map(i => ({ id:i.id, quantity:i.quantity }));
  try {
    const result = await api("/api/orders", { method:"POST", body:JSON.stringify(body) });
    const orderNumber = result.number;
    cart = []; saveCart();
    app.innerHTML = `<section class="section"><div class="checkout-box" style="max-width720px;margin:auto"><span class="eyebrow">Фармоиш қабул шуд</span><h1>${orderNumber}</h1><p>Рақами фармоишро нигоҳ доред. Вазъ: «Интизори тасдиқи пардохт».</p><h3>Пардохти Душанбе Сити</h3><p>Пайвасти расмии автоматӣ ҳоло дастрас нест. Ба ҳисоб ё терминали Душанбе Сити гузаред, маблағи фармоишро пардохт кунед ва ба мағоза баргардед. Пас аз пардохт расидро бор кунед.</p><h3>Фиристодани расид / скриншот</h3><p>Скриншотро худкор қабул намекунад; танҳо админ пардохти воқеиро тасдиқ мекунад.</p><input type="file" id="receiptFile" accept="image/png,image/jpeg,image/webp"><button class="btn primary" id="sendReceipt">Фиристодани расид</button><button class="btn outline" id="returnShop">Баргаштан ба мағоза</button><div id="receiptStatus"></div></div></section>`;
    $("#returnShop").onclick = () => homeView();
    $("#sendReceipt").addEventListener("click", async () => {
      const file = $("#receiptFile").files[0];
      if (!file) return toast("Акс интихоб кунед");
      if (file.size > 1_500_000) return toast("Андозаи акс аз 1.5 MB зиёд аст");
      const reader = new FileReader();
      reader.onload = async () => {
        try {
          await api("/api/payments/receipt", { method:"POST", body:JSON.stringify({ orderNumber, dataUrl:reader.result }) });
          $("#receiptStatus").innerHTML = "<p>Расид фиристода шуд. То санҷиши админ интизор шавед.</p>";
        } catch (error) { toast(error.message); }
      };
      reader.readAsDataURL(file);
    });
  } catch (error) { toast(error.message); }
}

async function adminCustomers() {
  const main = $("#adminMain");
  try {
    const rows = await api("/api/admin/customers");
    main.innerHTML = `<h2>Муштариён</h2><div class="table-wrap"><table><thead><tr><th>Ном</th><th>Телефон</th><th>Шумораи фармоиш</th><th>Санаи сабти ном</th></tr></thead><tbody>${rows.map(c => `<tr><td>${c.name}</td><td>${c.phone}</td><td>${c.order_count}</td><td>${new Date(c.created_at).toLocaleDateString("tg-TJ")}</td></tr>`).join("")}</tbody></table></div>`;
  } catch (error) { main.innerHTML = `<p>${error.message}</p>`; }
}

async function setupAdmin2fa() {
  try {
    const data = await api("/api/auth/admin/2fa/setup",{method:"POST",body:"{}"});
    $("#totpSecret").value = data.secret;
    $("#totpLink").href = data.otpauthUrl;
    $("#totpCode").value = "";
    $("#admin2faDialog").showModal();
  } catch (error) { toast(error.message); }
}

async function accountView() {
  try {
    const data = await api("/api/customer/me");
    app.innerHTML = `<section class="section"><div class="section-head"><h1>Ҳисоби ${data.customer.name}</h1><button class="btn outline" id="customerLogout">Баромад</button></div><div class="checkout-box"><h3>Фармоишҳои гузашта</h3>${data.orders.length ? `<div class="table-wrap"><table><thead><tr><th>Рақам</th><th>Маблағ</th><th>Ҳолат</th><th>Сана</th></tr></thead><tbody>${data.orders.map(o => `<tr><td>${o.number}</td><td>${money(o.total)}</td><td>${o.status}</td><td>${new Date(o.created_at).toLocaleDateString()}</td></tr>`).join("")}</tbody></table></div>` : "<p>Ҳоло фармоише нест.</p>"}</div></section>`;
    $("#customerLogout").onclick = () => { customerToken=null; customer=null; localStorage.removeItem("acsesuar_customer_token"); localStorage.removeItem("acsesuar_customer"); authWelcomeView(); };
  } catch (error) { toast(error.message); }
}

async function adminView() {
  if (!adminToken) { $("#adminDialog").showModal(); return; }
  app.innerHTML = `<div class="admin-layout"><aside class="admin-nav"><button class="active" data-admin-tab="dashboard">Панели оморӣ</button><button data-admin-tab="orders">Фармоишҳо</button><button data-admin-tab="products">Маҳсулот</button><button data-admin-tab="customers">Муштариён</button><button data-admin-tab="chat">Чат</button></aside><main class="admin-main" id="adminMain"></main></div>`;
  adminDashboard();
}
async function adminDashboard() {
  const main = $("#adminMain");
  try {
    const d = await api("/api/admin/dashboard");
    main.innerHTML = `<div class="section-head"><h2>Омори фурӯш</h2><button class="btn outline" id="open2fa">Танзими 2FA</button></div><div class="stat-grid"><div class="stat">Фармоишҳо<strong>${d.orders}</strong></div><div class="stat">Даромади тасдиқшуда<strong>${money(d.revenue)}</strong></div><div class="stat">Фармоишҳои нав<strong>${d.pending}</strong></div><div class="stat">Расидҳои интизор<strong>${d.receipts}</strong></div></div>`;
    $("#open2fa").onclick = setupAdmin2fa;
  } catch (error) { main.innerHTML = `<p>${error.message}</p>`; adminToken=null; sessionStorage.removeItem("acsesuar_admin_token"); }
}
async function adminOrders() {
  const main = $("#adminMain");
  const rows = await api("/api/admin/orders");
  main.innerHTML = `<h2>Фармоишҳо</h2><div class="table-wrap"><table><thead><tr><th>Рақам</th><th>Муштарӣ</th><th>Ҳолат</th><th>Пардохт</th><th>Амалиёт</th></tr></thead><tbody>${rows.map(o => `<tr><td>${o.number}</td><td>${o.customer_name}<br>${o.phone}</td><td><select data-order-status="${o.id}">${["new","waiting_payment","payment_confirmed","ready","in_transit","delivered","cancelled"].map(s => `<option ${o.status===s?"selected":""}>${s}</option>`).join("")}</select></td><td>${o.payment_status}</td><td><button class="filter" data-pay="${o.id}" data-status="confirmed">Тасдиқ</button> <button class="filter" data-pay="${o.id}" data-status="rejected">Рад</button></td></tr>`).join("")}</tbody></table></div>`;
}
async function adminProducts() {
  const main = $("#adminMain");
  const rows = await api("/api/admin/products");
  main.innerHTML = `<div class="section-head"><h2>Маҳсулот</h2><button class="btn primary" id="newProduct">+ Маҳсулоти нав</button></div><div class="table-wrap"><table><thead><tr><th>Акс</th><th>Ном / бренд</th><th>Нарх</th><th>Захира</th><th>Ҳолат</th><th>Амалиёт</th></tr></thead><tbody>${rows.map(p => `<tr><td><img src="${p.image||""}" alt="" style="width:58px;height:58px;object-fit:cover;border-radius:8px"></td><td><strong>${p.name_tj}</strong><br><small>${p.brand||""}</small></td><td>${money(p.price)}</td><td><input type="number" min="0" value="${p.stock}" data-stock="${p.id}" style="width:90px"></td><td>${p.deleted ? "Нестшуда" : p.active ? "Нашршуда":"Ғайрифаъол"}</td><td><button class="filter" data-edit-product="${p.id}">Таҳрир</button> <button class="filter" data-delete-product="${p.id}">Нест/ғайрифаъол</button></td></tr>`).join("")}</tbody></table></div><div id="productEditor"></div>`;
  $("#newProduct").onclick = () => openProductEditor();
  main.querySelectorAll("[data-edit-product]").forEach(button => button.onclick = () => openProductEditor(rows.find(p => p.id === Number(button.dataset.editProduct))));
  main.querySelectorAll("[data-delete-product]").forEach(button => button.onclick = async () => {
    if (!confirm("Маҳсулот нест ё ғайрифаъол карда шавад?")) return;
    try { await api(`/api/admin/products/${button.dataset.deleteProduct}`,{method:"DELETE"}); toast("Маҳсулот нест/ғайрифаъол шуд"); await loadCatalog(); adminProducts(); } catch(error){toast(error.message);} 
  });
  main.querySelectorAll("[data-stock]").forEach(input => input.onchange = async () => {
    const p = rows.find(row => row.id === Number(input.dataset.stock));
    if (!p) return;
    try { await api(`/api/admin/products/${p.id}`,{method:"PUT",body:JSON.stringify({...p,stock:Number(input.value)})}); toast("Захира нав шуд"); } catch(error){toast(error.message);}
  });
}

function openProductEditor(product = null) {
  const editor = $("#productEditor");
  const isEdit = !!product;
  editor.innerHTML = `<form class="checkout-box form" id="productForm">
    <h3>${isEdit ? "Таҳрири маҳсулот" : "Маҳсулоти нав"}</h3>
    <div class="auth-grid"><input name="name_tj" placeholder="Номи маҳсулот (тоҷикӣ)" value="${product?.name_tj||""}" required><input name="brand" placeholder="Бренд" value="${product?.brand||""}"></div>
    <div class="auth-grid"><input name="name_ru" placeholder="Ном (русӣ)" value="${product?.name_ru||""}"><input name="name_en" placeholder="Name (English)" value="${product?.name_en||""}"></div>
    <textarea name="description_tj" placeholder="Тавсифи маҳсулот ба тоҷикӣ">${product?.description_tj||""}</textarea>
    <div class="auth-grid"><input name="price" type="number" min="0" step="0.01" placeholder="Нарх TJS" value="${product?.price||""}" required><input name="stock" type="number" min="0" step="1" placeholder="Миқдори захира" value="${product?.stock||0}" required></div>
    <select name="category_id" required>${categories.map(c => `<option value="${c.id}" ${product?.category_id===c.id?"selected":""}>${c.name}</option>`).join("")}</select>
    <label><input type="checkbox" name="featured" ${product?.featured?"checked":""}> Маҳсулоти барҷаста</label>
    <label><input type="checkbox" name="active" ${product && product.active===0?"":"checked"}> Нашр шуд</label>
    <label>Аксҳо (JPG, JPEG, PNG, WEBP — то 5 MB ҳар акс)</label>
    <input id="productFiles" type="file" accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp" multiple>
    <div id="productPreviews" class="image-previews"></div>
    <button class="btn primary" type="submit">${isEdit ? "Сабти тағйирот" : "Сохтан ва бор кардани аксҳо"}</button>
  </form>`;
  const fileInput = $("#productFiles");
  const removedFiles = new Set();
  if (isEdit && Array.isArray(product.images)) {
    const previews = $("#productPreviews");
    previews.innerHTML = product.images.map(image => `<div class="preview" data-existing-image="${image.id}"><img src="${image.url}" alt=""><button type="button" data-delete-existing-image="${image.id}">×</button></div>`).join("");
  }
  fileInput.onchange = () => {
    const previews = $("#productPreviews");
    previews.innerHTML = "";
    [...fileInput.files].forEach(file => {
      if (file.size > 5_000_000) { toast(`Акс зиёда аз 5 MB аст: ${file.name}`); return; }
      if (!["image/jpeg","image/png","image/webp"].includes(file.type)) { toast(`Формати нодуруст: ${file.name}`); return; }
      const reader = new FileReader();
      reader.onload = () => previews.insertAdjacentHTML("beforeend", `<div class="preview" data-preview-name="${file.name}"><img src="${reader.result}" alt=""><button type="button" data-remove-preview>×</button></div>`);
      reader.readAsDataURL(file);
    });
  };
  $("#productPreviews").onclick = async event => {
    if (event.target.matches("[data-remove-preview]")) { const preview=event.target.parentElement; removedFiles.add(preview.dataset.previewName); preview.remove(); }
    if (event.target.matches("[data-delete-existing-image]")) {
      if (!confirm("Ин акс нест карда шавад?")) return;
      try { await api(`/api/admin/product-images/${event.target.dataset.deleteExistingImage}`,{method:"DELETE"}); event.target.parentElement.remove(); toast("Акс нест шуд"); await loadCatalog(); } catch(error){toast(error.message);} 
    }
  };
  $("#productForm").onsubmit = async event => {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    data.price=Number(data.price); data.stock=Number(data.stock); data.category_id=Number(data.category_id); data.featured=!!data.featured; data.active=data.active==="on";
    data.description_ru=data.description_ru||data.description_tj||""; data.description_en=data.description_en||data.description_tj||"";
    if (!data.name_tj?.trim() || !Number.isFinite(data.price) || data.price<0 || !Number.isInteger(data.stock) || data.stock<0) return toast("Маълумоти маҳсулот нопурра ё нодуруст аст");
    try {
      let id = product?.id;
      if (isEdit) await api(`/api/admin/products/${id}`,{method:"PUT",body:JSON.stringify(data)});
      else id = (await api("/api/admin/products",{method:"POST",body:JSON.stringify(data)})).id;
      const selected = [...fileInput.files].filter(file => !removedFiles.has(file.name));
      if (selected.length) {
        const files = [];
        for (const file of selected) {
          if (file.size>5_000_000 || !["image/jpeg","image/png","image/webp"].includes(file.type)) continue;
          files.push(await new Promise(resolve => { const r=new FileReader(); r.onload=()=>resolve({dataUrl:r.result}); r.readAsDataURL(file); }));
        }
        if (files.length) await api(`/api/admin/products/${id}/images`,{method:"POST",body:JSON.stringify({files})});
      }
      toast(isEdit ? "Маҳсулот нав шуд" : "Маҳсулот ва аксҳо захира шуданд");
      await loadCatalog(); adminProducts();
    } catch(error){toast(error.message);}
  };
}
async function adminChat() {
  const main = $("#adminMain");
  const rows = await api("/api/admin/chat");
  main.innerHTML = `<h2>Чати дастгирӣ</h2><div class="table-wrap"><table><tbody>${rows.map(r => `<tr><td><strong>${r.customer_name}</strong><br>${r.phone}<br><small>${r.last_message||""}</small></td><td><button class="filter" data-thread="${r.id}">Вокуниш</button></td></tr>`).join("")}</tbody></table></div>`;
}

document.addEventListener("click", async event => {
  const target = event.target;
  if (target.matches("[data-close]")) document.querySelector("#"+target.dataset.close).close();
  if (target.matches("[data-route]")) { target.dataset.route === "catalog" ? catalogView() : homeView(); }
  if (target.matches("[data-category]")) { catalogView(Number(target.dataset.category)); $("#drawer").classList.remove("open"); $("#overlay").classList.remove("open"); }
  if (target.matches("[data-filter]")) catalogView(target.dataset.filter === "all" ? null : Number(target.dataset.filter));
  if (target.matches("[data-product]")) productView(Number(target.dataset.product));
  if (target.matches("[data-add]")) addToCart(Number(target.dataset.add));
  if (target.matches("[data-qty]")) {
    const item = cart.find(i => i.id === Number(target.dataset.qty));
    if (item) { item.quantity += Number(target.dataset.delta); if (item.quantity < 1) cart = cart.filter(i => i.id !== item.id); saveCart(); }
  }
  if (target.matches("[data-admin-tab]")) {
    document.querySelectorAll("[data-admin-tab]").forEach(b => b.classList.remove("active")); target.classList.add("active");
    if (target.dataset.adminTab === "dashboard") adminDashboard();
    if (target.dataset.adminTab === "orders") adminOrders();
    if (target.dataset.adminTab === "products") adminProducts();
    if (target.dataset.adminTab === "customers") adminCustomers();
    if (target.dataset.adminTab === "chat") adminChat();
  }
  if (target.matches("[data-order-status]")) {} 
  if (target.matches("[data-pay]")) {
    const id = Number(target.dataset.pay), status = target.dataset.status;
    let reason = "";
    if (status === "rejected") reason = prompt("Сабаби рад кардани расид:");
    try { await api(`/api/admin/orders/${id}/payment`,{method:"POST",body:JSON.stringify({status,status:status==="confirmed"?"confirmed":"rejected",reason})}); toast("Ҳолати пардохт нав шуд"); adminOrders(); } catch(er){toast(er.message);}
  }
  if (target.matches("[data-thread]")) {
    const id = Number(target.dataset.thread);
    const messages = await api(`/api/admin/chat/${id}`);
    const main = $("#adminMain");
    main.insertAdjacentHTML("beforeend", `<div class="checkout-box"><h3>Сӯҳбат</h3>${messages.map(m=>`<p><b>${m.sender}</b>: ${m.message}</p>`).join("")}<form id="replyForm" class="form"><textarea name="message" required></textarea><button class="btn primary">Ҷавоб</button></form></div>`);
    $("#replyForm").onsubmit = async e => { e.preventDefault(); const message = new FormData(e.target).get("message"); await api(`/api/admin/chat/${id}/reply`,{method:"POST",body:JSON.stringify({message})}); toast("Ҷавоб фиристода шуд"); adminChat(); };
  }
});
document.addEventListener("change", async event => {
  if (event.target.matches("[data-order-status]")) {
    const id = Number(event.target.dataset.orderStatus);
    try { await api(`/api/admin/orders/${id}/status`,{method:"POST",body:JSON.stringify({status:event.target.value})}); toast("Ҳолати фармоиш нав шуд"); } catch(e){toast(e.message);}
  }
});
document.querySelectorAll("[data-auth-tab]").forEach(button => {
  button.onclick = () => showAuthTab(button.dataset.authTab);
});
$("#adminResetForm").onsubmit = async event => {
  event.preventDefault();
  const data = new FormData(event.target);
  if (data.get("password") !== data.get("confirm")) return toast("Паролҳо баробар нестанд");
  try {
    await api("/api/auth/admin/reset",{method:"POST",body:JSON.stringify({password:data.get("password")})});
    $("#adminResetDialog").close();
    toast("Пароли нав захира шуд");
    adminView();
  } catch (error) { toast(error.message); }
};
$("#enable2fa").onclick = async () => {
  const code = $("#totpCode").value.trim();
  if (!/^\d{6}$/.test(code)) return toast("Коди 6-рақамаи 2FA-ро ворид кунед");
  try {
    await api("/api/auth/admin/2fa/verify",{method:"POST",body:JSON.stringify({code})});
    $("#admin2faDialog").close();
    toast("2FA фаъол шуд");
  } catch (error) { toast(error.message); }
};
$("#customerRegister").onsubmit = async event => {
  event.preventDefault();
  try {
    const data = await api("/api/auth/customer/register",{method:"POST",body:JSON.stringify(Object.fromEntries(new FormData(event.target)))});
    customerToken=data.token; customer=data.customer;
    localStorage.setItem("acsesuar_customer_token",customerToken);
    localStorage.setItem("acsesuar_customer",JSON.stringify(customer));
    $("#accountDialog").close(); toast("Сабти ном анҷом ёфт"); homeView();
  } catch(error) { toast(error.message); }
};
$("#customerLogin").onsubmit = async event => {
  event.preventDefault();
  try {
    const data = await api("/api/auth/customer/login",{method:"POST",body:JSON.stringify(Object.fromEntries(new FormData(event.target)))});
    customerToken=data.token; customer=data.customer;
    localStorage.setItem("acsesuar_customer_token",customerToken);
    localStorage.setItem("acsesuar_customer",JSON.stringify(customer));
    $("#accountDialog").close(); toast("Хуш омадед"); homeView();
  } catch(error) {
    if (await enterAsAdmin(Object.fromEntries(new FormData($("#customerLogin"))))) $("#accountDialog").close();
    else toast(error.message);
  }
};

$("#menuBtn").onclick = () => { $("#drawer").classList.add("open"); $("#overlay").classList.add("open"); };
$("#drawerClose").onclick = $("#overlay").onclick = () => { $("#drawer").classList.remove("open"); $("#overlay").classList.remove("open"); };
$("#cartBtn").onclick = () => $("#cartDialog").showModal();
$("#chatBtn").onclick = () => $("#chatDialog").showModal();
$("#adminBtn").onclick = adminView;
$("#accountBtn").onclick = () => {
  if (!customerToken) registerView();
  else accountView();
};
$("#checkoutBtn").onclick = () => { $("#cartDialog").close(); checkoutView(); };
$("#searchForm").onsubmit = event => { event.preventDefault(); catalogView(null, $("#searchInput").value.trim()); };
$("#langBtn").onclick = () => { lang = lang === "tj" ? "ru" : lang === "ru" ? "en" : "tj"; localStorage.setItem("acsesuar_lang",lang); $("#langBtn").textContent = lang.toUpperCase().replace("TJ","TJ"); loadCatalog().then(homeView); };
$("#chatForm").onsubmit = async event => { event.preventDefault(); try { await api("/api/chat/threads",{method:"POST",body:JSON.stringify(Object.fromEntries(new FormData(event.target)))}); event.target.reset(); $("#chatDialog").close(); toast("Паём ба менеҷер фиристода шуд"); } catch(e){toast(e.message);} };
$("#adminCodeToggle").onclick = event => {
  const input = event.currentTarget.previousElementSibling;
  input.type = input.type === "password" ? "text" : "password";
  event.currentTarget.textContent = input.type === "password" ? "Нишон додан" : "Пинҳон кардан";
};
$("#adminLogin").onsubmit = async event => {
  event.preventDefault();
  const submit = $(".auth-submit", event.currentTarget);
  const errorBox = $("#adminLoginError");
  errorBox.textContent = "";
  submit.disabled = true;
  submit.textContent = "Воридшавӣ...";
  try {
    const formData = new FormData(event.currentTarget);
    const phone = String(formData.get("phone") || "").replace(/\D/g, "");
    const code = String(formData.get("code") || "").trim();
    const totp = String(formData.get("totp") || "").trim();
    if (!phone || !code) throw new Error("Рақами телефон ва рамз ҳатми мебошанд");
    const data = await api("/api/auth/admin/login",{method:"POST",body:JSON.stringify({ phone, code, totp })});
    adminToken=data.token; adminInfo=data; sessionStorage.setItem("acsesuar_admin_token",adminToken); sessionStorage.setItem("acsesuar_admin_info",JSON.stringify(adminInfo)); $("#adminDialog").close();
    if (data.mustReset) {
      $("#adminResetDialog").showModal();
    } else {
      adminView();
    }
  } catch(e){errorBox.textContent=e.message;}
  finally { submit.disabled=false; submit.textContent="Ворид шудан"; }
};

loadCatalog().then(async () => {
  if (!customerToken) return authWelcomeView();
  try {
    await api("/api/customer/me");
    homeView();
  } catch {
    customerToken = null;
    customer = null;
    localStorage.removeItem("acsesuar_customer_token");
    localStorage.removeItem("acsesuar_customer");
    authWelcomeView();
  }
});
