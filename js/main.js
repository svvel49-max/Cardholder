/* =========================================================
   Майстерня натуральної шкіри — скрипти сайту
   Увесь вміст береться з data/site-data.js (редагується в admin.html).
   ========================================================= */

/* Режим перегляду чернетки з адмінки: index.html?preview */
const DRAFT_KEY = "lw-admin-draft";
let DATA = window.SITE_DATA || {};
if (new URLSearchParams(location.search).has("preview")) {
  try {
    const draft = JSON.parse(localStorage.getItem(DRAFT_KEY));
    if (draft) DATA = draft;
  } catch (e) { /* немає чернетки — показуємо збережені дані */ }
}

/* ---------- Допоміжні ---------- */
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
/* *текст* → курсив-акцент, новий рядок → перенос */
const rich = (s) => esc(s).replace(/\*(.+?)\*/g, "<em>$1</em>").replace(/\n/g, "<br>");
const get = (path) => path.split(".").reduce((o, k) => (o == null ? o : o[k]), DATA);
const formatPrice = (n) => Number(n || 0).toLocaleString("uk-UA").replace(/,/g, " ") + " ₴";
const colorById = (id) => (DATA.colors || []).find((c) => c.id === id) || { id, name: id, hex: "#8C5230" };

/* ---------- Плейсхолдери та фото ----------
   Якщо файл існує — показуємо фото, інакше плейсхолдер із назвою файлу. */
function createPlaceholder(src, alt, hint) {
  const ph = document.createElement("div");
  ph.className = "ph";
  ph.dataset.src = src || "";
  ph.dataset.alt = alt || "";
  const label = !src ? "Фото не додано" : src.startsWith("data:") ? "Фото" : src;
  ph.innerHTML = `<span class="ph__label">${esc(label)}</span>${hint ? `<span class="ph__hint">${esc(hint)}</span>` : ""}`;
  return ph;
}

function tryLoadImage(ph) {
  const src = ph.dataset.src;
  if (!src) return;
  const img = new Image();
  img.onload = () => {
    img.className = "ph-img";
    img.alt = ph.dataset.alt || "";
    ph.replaceWith(img);
  };
  img.src = src;
}

function renderMedia(container, src, alt) {
  container.innerHTML = "";
  const ph = createPlaceholder(src, alt, container.dataset.phHint);
  ph.classList.add(container.dataset.phClass);
  container.appendChild(ph);
  tryLoadImage(ph);
}

/* ---------- Загальний вміст ---------- */
function renderContent() {
  const name = get("brand.name") || "";
  DATA.brand = DATA.brand || {};
  DATA.brand.initial = name.trim().charAt(0).toUpperCase();
  document.title = `${name} — картхолдери та гаманці ручної роботи`;

  $$("[data-bind]").forEach((el) => (el.textContent = get(el.dataset.bind) ?? ""));
  $$("[data-bind-rich]").forEach((el) => (el.innerHTML = rich(get(el.dataset.bindRich))));
  // Логотип: перше слово, потім перенос
  const [first, ...rest] = name.split(" ");
  $$("[data-bind-logo]").forEach((el) => (el.innerHTML = esc(first) + (rest.length ? "<br>" + esc(rest.join(" ")) : "")));

  $("#heroFacts").innerHTML = (get("hero.facts") || [])
    .map((f) => `<li><strong>${esc(f.value)}</strong><span>${esc(f.label)}</span></li>`).join("");

  renderMedia($("#heroMedia"), get("hero.image"), "Виріб з натуральної шкіри");
  renderMedia($("#craftMedia"), get("craft.image"), "Ручний шов на натуральній шкірі крупним планом");

  $("#craftList").innerHTML = (get("craft.items") || []).map((it, i) => `
    <article class="craft__item">
      <span class="craft__num">${String(i + 1).padStart(2, "0")}</span>
      <div><h3>${esc(it.title)}</h3><p>${esc(it.text)}</p></div>
    </article>`).join("");

  $("#accordion").innerHTML = (DATA.faq || []).map((f, i) => `
    <div class="accordion__item">
      <button class="accordion__btn" aria-expanded="false" aria-controls="faq-${i}" id="faq-${i}-btn">
        ${esc(f.q)}<span class="accordion__icon" aria-hidden="true"></span>
      </button>
      <div class="accordion__panel" id="faq-${i}" role="region" aria-labelledby="faq-${i}-btn">
        <div class="accordion__content"><p>${esc(f.a)}</p></div>
      </div>
    </div>`).join("");

  const c = DATA.contacts || {};
  const tel = (c.phone || "").replace(/[^\d+]/g, "");
  $("#contactList").innerHTML = [
    c.phone && `<li><span>Телефон</span><a href="tel:${esc(tel)}">${esc(c.phone)}</a></li>`,
    c.email && `<li><span>Пошта</span><a href="mailto:${esc(c.email)}">${esc(c.email)}</a></li>`,
    c.address && `<li><span>Майстерня</span>${esc(c.address)}</li>`,
  ].filter(Boolean).join("");

  $("#footerSocials").insertAdjacentHTML("beforeend", (DATA.socials || [])
    .filter((s) => s.label && s.url)
    .map((s) => `<a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.label)}</a>`).join(""));
}

/* ---------- Каталог ---------- */
function renderGallery(card, product, color) {
  const gallery = $(".gallery", card);
  const track = $(".gallery__track", gallery);
  const dots = $(".gallery__dots", gallery);
  const images = product.images && product.images.length ? product.images : [""];

  track.innerHTML = "";
  dots.innerHTML = "";
  track.style.transform = "translateX(0)";
  gallery.dataset.index = "0";
  gallery.dataset.count = images.length;

  images.forEach((src, i) => {
    const slide = document.createElement("div");
    slide.className = "gallery__slide";
    const ph = createPlaceholder(src, `${product.title}, фото ${i + 1}`, images.length > 1 ? `Фото ${i + 1} з ${images.length}` : "");
    ph.style.setProperty("--ph-color", color.hex);
    slide.appendChild(ph);
    track.appendChild(slide);
    tryLoadImage(ph);

    const dot = document.createElement("button");
    dot.className = "gallery__dot" + (i === 0 ? " is-active" : "");
    dot.setAttribute("aria-label", `Фото ${i + 1}`);
    dot.addEventListener("click", () => goToSlide(gallery, i));
    dots.appendChild(dot);
  });

  const single = images.length < 2;
  $$(".gallery__btn", gallery).forEach((b) => (b.hidden = single));
  dots.hidden = single;
}

function goToSlide(gallery, index) {
  const count = +gallery.dataset.count;
  const i = (index + count) % count;
  gallery.dataset.index = i;
  $(".gallery__track", gallery).style.transform = `translateX(-${i * 100}%)`;
  $$(".gallery__dot", gallery).forEach((d, n) => d.classList.toggle("is-active", n === i));
}

function renderProducts() {
  const wrap = $("#products");

  (DATA.products || []).filter((p) => !p.hidden).forEach((p) => {
    const colors = (p.colors || []).map(colorById);
    if (!colors.length) colors.push({ name: "—", hex: "#8C5230" });

    const card = document.createElement("article");
    card.className = "card";
    card.dataset.type = p.type;
    card.dataset.colorIndex = "0";

    card.innerHTML = `
      <div class="gallery">
        ${p.badge ? `<span class="card__badge">${esc(p.badge)}</span>` : ""}
        <div class="gallery__track"></div>
        <button class="gallery__btn gallery__btn--prev" aria-label="Попереднє фото">‹</button>
        <button class="gallery__btn gallery__btn--next" aria-label="Наступне фото">›</button>
        <div class="gallery__dots"></div>
      </div>
      <div class="card__body">
        <h3 class="card__title">${esc(p.title)}</h3>
        <p class="card__desc">${esc(p.desc)}</p>
        <ul class="card__specs">${(p.capacity || []).map((c) => `<li>${esc(c)}</li>`).join("")}</ul>
        <div class="colors">
          <p class="colors__label">Колір шкіри: <b class="colors__name">${esc(colors[0].name)}</b></p>
          <div class="colors__list" role="radiogroup" aria-label="Колір шкіри">
            ${colors.map((c, i) => `
              <button class="swatch${i === 0 ? " is-active" : ""}" style="--c:${esc(c.hex)}"
                role="radio" aria-checked="${i === 0}" aria-label="${esc(c.name)}" title="${esc(c.name)}" data-index="${i}"></button>
            `).join("")}
          </div>
        </div>
        <div class="card__footer">
          <span class="card__price">${formatPrice(p.price)}</span>
          <button class="btn btn--small js-order">Замовити</button>
        </div>
      </div>`;

    wrap.appendChild(card);
    renderGallery(card, p, colors[0]);

    const gallery = $(".gallery", card);
    $(".gallery__btn--prev", card).addEventListener("click", () => goToSlide(gallery, +gallery.dataset.index - 1));
    $(".gallery__btn--next", card).addEventListener("click", () => goToSlide(gallery, +gallery.dataset.index + 1));
    addSwipe(gallery);

    $$(".swatch", card).forEach((sw) => {
      sw.addEventListener("click", () => {
        const i = +sw.dataset.index;
        card.dataset.colorIndex = i;
        $$(".swatch", card).forEach((s) => {
          s.classList.toggle("is-active", s === sw);
          s.setAttribute("aria-checked", s === sw);
        });
        $(".colors__name", card).textContent = colors[i].name;
        // Перефарбовуємо плейсхолдери (справжні фото не змінюються)
        $$(".ph", card).forEach((ph) => ph.style.setProperty("--ph-color", colors[i].hex));
      });
    });

    $(".js-order", card).addEventListener("click", () => openOrder(p, colors, +card.dataset.colorIndex));
  });
}

function addSwipe(gallery) {
  let startX = null;
  gallery.addEventListener("touchstart", (e) => (startX = e.touches[0].clientX), { passive: true });
  gallery.addEventListener("touchend", (e) => {
    if (startX === null) return;
    const dx = e.changedTouches[0].clientX - startX;
    if (Math.abs(dx) > 40) goToSlide(gallery, +gallery.dataset.index + (dx < 0 ? 1 : -1));
    startX = null;
  });
}

/* ---------- Фільтр ---------- */
function initFilters() {
  $$(".filter").forEach((btn) => {
    btn.addEventListener("click", () => {
      const f = btn.dataset.filter;
      $$(".filter").forEach((b) => {
        b.classList.toggle("is-active", b === btn);
        b.setAttribute("aria-selected", b === btn);
      });
      $$(".card").forEach((card) => {
        const show = f === "all" || card.dataset.type === f;
        card.classList.toggle("is-hidden", !show);
        if (show) { card.style.animation = "none"; void card.offsetHeight; card.style.animation = ""; }
      });
    });
  });
}

/* ---------- Модальне вікно замовлення ---------- */
const modal = $("#orderModal");
let lastFocus = null;

function openOrder(product, colors, colorIndex) {
  const form = $("#orderForm");
  form.reset();
  clearStatus(form);

  $("#orderModel").value = product.title;
  $("#orderColor").innerHTML = colors.map((c, i) => `<option${i === colorIndex ? " selected" : ""}>${esc(c.name)}</option>`).join("");
  $("#orderPrice").textContent = formatPrice(product.price);

  lastFocus = document.activeElement;
  modal.classList.add("is-open");
  modal.setAttribute("aria-hidden", "false");
  document.body.classList.add("no-scroll");
  setTimeout(() => $('input[name="name"]', form).focus(), 50);
}

function closeOrder() {
  modal.classList.remove("is-open");
  modal.setAttribute("aria-hidden", "true");
  document.body.classList.remove("no-scroll");
  if (lastFocus) lastFocus.focus();
}

function initModal() {
  $$("[data-close]", modal).forEach((el) => el.addEventListener("click", closeOrder));
  document.addEventListener("keydown", (e) => {
    if (!modal.classList.contains("is-open")) return;
    if (e.key === "Escape") closeOrder();
    if (e.key === "Tab") {
      const items = $$("button, input:not([readonly]), select, textarea", modal).filter((el) => !el.disabled);
      const first = items[0], last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  });
}

/* ---------- Форми ---------- */
function clearStatus(form) {
  const st = $(".form__status", form);
  st.textContent = "";
  st.className = "form__status";
  $$(".field", form).forEach((f) => f.classList.remove("is-invalid"));
}

function validate(form) {
  let ok = true;
  $$("[required]", form).forEach((input) => {
    let valid = input.value.trim().length > 1;
    if (input.type === "tel") valid = input.value.replace(/\D/g, "").length >= 10;
    input.closest(".field").classList.toggle("is-invalid", !valid);
    if (!valid) ok = false;
  });
  return ok;
}

/*
  Відправка заявки. Зараз — імітація без сервера.
  Щоб отримувати заявки, замініть тіло функції, наприклад:
    return fetch("https://formspree.io/f/ВАШ_ID", {
      method: "POST",
      headers: { Accept: "application/json" },
      body: new FormData(form),
    }).then((r) => { if (!r.ok) throw new Error(); });
*/
function sendForm(form) {
  console.log("Заявка:", Object.fromEntries(new FormData(form)));
  return new Promise((resolve) => setTimeout(resolve, 600));
}

function initForm(form, successText, onSuccess) {
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    clearStatus(form);
    const status = $(".form__status", form);

    if (!validate(form)) {
      status.textContent = "Будь ласка, вкажіть ім'я та номер телефону.";
      status.classList.add("is-error");
      return;
    }

    const btn = $('button[type="submit"]', form);
    btn.disabled = true;
    const label = btn.textContent;
    btn.textContent = "Надсилаємо…";

    sendForm(form)
      .then(() => {
        status.textContent = successText;
        status.classList.add("is-ok");
        form.reset();
        if (onSuccess) onSuccess();
      })
      .catch(() => {
        status.textContent = "Не вдалося надіслати. Спробуйте ще раз або зателефонуйте нам.";
        status.classList.add("is-error");
      })
      .finally(() => {
        btn.disabled = false;
        btn.textContent = label;
      });
  });
}

/* ---------- Акордеон ---------- */
function initAccordion() {
  $$(".accordion__btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const open = btn.getAttribute("aria-expanded") === "true";
      $$(".accordion__btn").forEach((b) => {
        b.setAttribute("aria-expanded", "false");
        $("#" + b.getAttribute("aria-controls")).classList.remove("is-open");
      });
      if (!open) {
        btn.setAttribute("aria-expanded", "true");
        $("#" + btn.getAttribute("aria-controls")).classList.add("is-open");
      }
    });
  });
}

/* ---------- Шапка та мобільне меню ---------- */
function initHeader() {
  const header = $(".header");
  const burger = $("#burger");
  const nav = $("#nav");

  const onScroll = () => header.classList.toggle("is-scrolled", window.scrollY > 10);
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  const setMenu = (open) => {
    nav.classList.toggle("is-open", open);
    burger.setAttribute("aria-expanded", open);
    burger.setAttribute("aria-label", open ? "Закрити меню" : "Відкрити меню");
  };
  burger.addEventListener("click", () => setMenu(!nav.classList.contains("is-open")));
  $$("a", nav).forEach((a) => a.addEventListener("click", () => setMenu(false)));
}

/* ---------- Старт ---------- */
document.addEventListener("DOMContentLoaded", () => {
  renderContent();
  renderProducts();
  initFilters();
  initModal();
  initAccordion();
  initHeader();

  initForm($("#orderForm"), "Дякуємо! Майстер зв'яжеться з вами найближчим часом.", () => setTimeout(closeOrder, 2200));
  initForm($("#contactForm"), "Дякуємо за повідомлення — відповімо протягом дня.");

  $("#year").textContent = new Date().getFullYear();
});
