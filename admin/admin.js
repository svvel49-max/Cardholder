/* =========================================================
   Адмін-панель «Майстерня натуральної шкіри»

   Як це працює:
   - Дані сайту лежать у data/site-data.js (window.SITE_DATA).
   - Панель редагує їх у пам'яті й автоматично зберігає чернетку в браузері.
   - «Зберегти зміни»:
       • якщо підключено папку сайту (Chrome / Edge) — записує data/site-data.js
         і фото в images/ прямо на диск;
       • інакше — завантажує файл site-data.js, яким треба замінити data/site-data.js.
   ========================================================= */

const DRAFT_KEY = "lw-admin-draft";
const clone = (o) => JSON.parse(JSON.stringify(o));
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

let original = normalize(clone(window.SITE_DATA || {}));
let data = clone(original);
let dirty = false;
let dirHandle = null;
let dirGranted = false;
let currentTab = "general";
const openProducts = new Set();

const GH_KEY = "lw-admin-github";
let gh = null;          // { owner, repo, branch, token } — коли підключено GitHub
const previewMap = {};  // шлях фото → локальна копія, поки сайт ще не оновився
try { gh = JSON.parse(localStorage.getItem(GH_KEY)); } catch { gh = null; }

const TYPES = { cardholder: "Картхолдер", wallet: "Гаманець" };

function normalize(d) {
  d.brand = d.brand || {};
  d.contacts = d.contacts || {};
  d.socials = d.socials || [];
  d.hero = d.hero || {};
  d.hero.facts = d.hero.facts || [];
  d.catalog = d.catalog || {};
  d.craft = d.craft || {};
  d.craft.items = d.craft.items || [];
  d.faq = d.faq || [];
  d.contact = d.contact || {};
  d.colors = d.colors || [];
  d.products = d.products || [];
  d.products.forEach((p) => {
    p.images = p.images || [];
    p.colors = p.colors || [];
    p.capacity = p.capacity || [];
  });
  return d;
}

/* ---------- Конструктор елементів ---------- */
function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === "class") el.className = v;
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (["value", "checked", "disabled", "type", "multiple", "accept", "open"].includes(k)) el[k] = v;
    else el.setAttribute(k, v);
  }
  kids.flat(Infinity).forEach((c) => {
    if (c == null || c === false) return;
    el.append(c.nodeType ? c : String(c));
  });
  return el;
}

/* ---------- Сповіщення та статус ---------- */
let toastTimer;
function toast(msg, isErr = false, ms = 3500) {
  const t = $("#toast");
  t.textContent = msg;
  t.className = "toast is-show" + (isErr ? " toast--err" : "");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("is-show"), ms);
}

function updateStatus() {
  const s = $("#status");
  s.textContent = dirty ? "Є незбережені зміни" : "Усе збережено";
  s.className = "status" + (dirty ? " status--dirty" : "");
}

let draftTimer;
function saveDraftNow() {
  clearTimeout(draftTimer);
  try {
    localStorage.setItem(DRAFT_KEY, JSON.stringify(data));
  } catch (e) {
    toast("Чернетка завелика для автозбереження (багато фото). Натисніть «Зберегти зміни».", true, 6000);
  }
}
function changed(refresh) {
  dirty = true;
  updateStatus();
  clearTimeout(draftTimer);
  draftTimer = setTimeout(saveDraftNow, 300);
  if (typeof refresh === "function") refresh();
}

/* ---------- Поля форм ---------- */
function field(label, obj, key, opts = {}) {
  const input = opts.multiline
    ? h("textarea", { rows: opts.rows || 3, placeholder: opts.placeholder })
    : h("input", { type: opts.type || "text", placeholder: opts.placeholder, min: opts.min, step: opts.step });
  input.value = obj[key] ?? "";
  input.addEventListener("input", () => {
    obj[key] = opts.type === "number" ? (input.value === "" ? 0 : Number(input.value)) : input.value;
    changed(opts.refresh);
  });
  return h("label", { class: "f" }, h("span", {}, label), input, opts.hint && h("small", {}, opts.hint));
}

/* Масив рядків ⇄ textarea (кожен пункт з нового рядка) */
function linesField(label, obj, key, hint) {
  const ta = h("textarea", { rows: 3 });
  ta.value = (obj[key] || []).join("\n");
  ta.addEventListener("input", () => {
    obj[key] = ta.value.split("\n").map((s) => s.trim()).filter(Boolean);
    changed();
  });
  return h("label", { class: "f" }, h("span", {}, label), ta, hint && h("small", {}, hint));
}

function move(arr, i, dir) {
  const j = i + dir;
  if (j < 0 || j >= arr.length) return;
  [arr[i], arr[j]] = [arr[j], arr[i]];
}

/* Універсальний редактор списку (факти, запитання, соцмережі…) */
function listEditor(arr, renderItem, makeNew, addLabel, onRemove) {
  const wrap = h("div", { class: "list" });
  const draw = () => {
    wrap.innerHTML = "";
    arr.forEach((item, i) => {
      wrap.append(h("div", { class: "row" },
        h("div", { class: "stack" }, renderItem(item, i)),
        h("div", { class: "row__tools" },
          h("button", { class: "icon-btn", title: "Вище", disabled: i === 0, onclick: () => { move(arr, i, -1); changed(); draw(); } }, "↑"),
          h("button", { class: "icon-btn", title: "Нижче", disabled: i === arr.length - 1, onclick: () => { move(arr, i, 1); changed(); draw(); } }, "↓"),
          h("button", {
            class: "icon-btn icon-btn--danger", title: "Видалити",
            onclick: () => {
              if (!confirm("Видалити цей пункт?")) return;
              const [removed] = arr.splice(i, 1);
              if (onRemove) onRemove(removed);
              changed(); draw();
            },
          }, "×"))));
    });
    wrap.append(h("div", {}, h("button", {
      class: "abtn abtn--ghost abtn--small",
      onclick: () => { arr.push(makeNew()); changed(); draw(); },
    }, "+ " + addLabel)));
  };
  draw();
  return wrap;
}

/* ---------- Фото ---------- */
function thumb(src, hex = "#3B2A22") {
  const el = h("div", { class: "thumb", style: `background:${hex}` });
  if (src) {
    const img = h("img", { alt: "" });
    img.onerror = () => img.remove();
    img.src = previewMap[src] || src;
    el.append(img);
  }
  const label = !src ? "немає фото" : src.startsWith("data:") ? "нове фото" : src.split("/").pop();
  el.append(h("span", {}, label));
  return el;
}

function loadImageEl(file) {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); res(img); };
    img.onerror = () => { URL.revokeObjectURL(url); rej(new Error("Не вдалося прочитати зображення")); };
    img.src = url;
  });
}

/* Стискаємо фото до 1600 px по довшій стороні — сайт вантажиться швидше */
async function processImage(file) {
  const img = await loadImageEl(file);
  const max = 1600;
  const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement("canvas");
  c.width = Math.round(img.naturalWidth * k);
  c.height = Math.round(img.naturalHeight * k);
  c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
  return new Promise((res) => c.toBlob(res, "image/jpeg", 0.86));
}

const blobToDataURL = (blob) => new Promise((res) => {
  const r = new FileReader();
  r.onload = () => res(r.result);
  r.readAsDataURL(blob);
});

const slug = (s) => String(s || "photo").toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-|-$/g, "") || "photo";
const uniqueName = (base) => `${slug(base)}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}.jpg`;

/* Записує фото в images/ — на GitHub або в підключену папку */
async function writeImage(blob, base) {
  const name = uniqueName(base);
  const path = "images/" + name;
  if (gh) {
    const dataUrl = await blobToDataURL(blob);
    await ghPutFile(path, dataUrl.split(",")[1], `Фото: ${name}`);
    previewMap[path] = dataUrl; // поки GitHub Pages не оновився, показуємо локальну копію
    return path;
  }
  const imgDir = await dirHandle.getDirectoryHandle("images", { create: true });
  await writeFile(imgDir, name, blob);
  return path;
}

/* Повертає шлях для сайту: файл у images/ (GitHub або папка) або data-URL */
async function storeImage(file, base) {
  const blob = await processImage(file);
  if (gh || (dirHandle && (await hasPerm(true)))) return writeImage(blob, base);
  return blobToDataURL(blob);
}

function uploadButton(text, multiple, cb, cls = "abtn abtn--ghost abtn--small") {
  const input = h("input", { type: "file", accept: "image/*", multiple, style: "display:none" });
  input.addEventListener("change", async () => {
    const files = [...input.files];
    input.value = "";
    if (!files.length) return;
    toast("Обробляємо фото…", false, 20000);
    try {
      await cb(files);
      toast(files.length > 1 ? `Додано фото: ${files.length}` : "Фото додано");
    } catch (e) {
      console.error(e);
      toast("Не вдалося додати фото: " + e.message, true);
    }
  });
  return h("span", {}, input, h("button", { class: cls, type: "button", onclick: () => input.click() }, text));
}

function imageField(label, obj, key, base, hint) {
  const wrap = h("div", { class: "f" });
  const draw = () => {
    wrap.innerHTML = "";
    const val = obj[key] || "";
    const pathInput = h("input", { type: "text", value: val.startsWith("data:") ? "" : val, placeholder: "images/назва.jpg" });
    pathInput.addEventListener("change", () => { obj[key] = pathInput.value.trim(); changed(); draw(); });
    wrap.append(
      h("span", {}, label),
      h("div", { class: "img-field" },
        thumb(val),
        h("div", { class: "img-field__tools" },
          h("div", { class: "btns" },
            uploadButton(val ? "Замінити фото" : "Завантажити фото", false, async (files) => {
              obj[key] = await storeImage(files[0], base);
              changed(); draw();
            }),
            val && h("button", { class: "abtn abtn--danger abtn--small", type: "button", onclick: () => { obj[key] = ""; changed(); draw(); } }, "Прибрати")),
          h("label", { class: "f" }, h("small", {}, "або шлях до файлу в папці сайту"), pathInput),
          hint && h("small", {}, hint))));
  };
  draw();
  return wrap;
}

function galleryEditor(p, onChange) {
  const wrap = h("div", { class: "gallery-edit" });
  const hex = () => (data.colors.find((c) => c.id === p.colors[0]) || {}).hex;
  const draw = () => {
    wrap.innerHTML = "";
    p.images.forEach((src, i) => {
      wrap.append(h("div", { class: "gitem" + (i === 0 ? " gitem--main" : "") },
        thumb(src, hex()),
        h("div", { class: "btns" },
          h("button", { class: "icon-btn", title: "Лівіше", disabled: i === 0, onclick: () => { move(p.images, i, -1); changed(onChange); draw(); } }, "←"),
          h("button", { class: "icon-btn", title: "Правіше", disabled: i === p.images.length - 1, onclick: () => { move(p.images, i, 1); changed(onChange); draw(); } }, "→"),
          h("button", { class: "icon-btn icon-btn--danger", title: "Видалити фото", onclick: () => { p.images.splice(i, 1); changed(onChange); draw(); } }, "×"))));
    });
    const tile = uploadButton("+ Додати фото", true, async (files) => {
      for (const f of files) p.images.push(await storeImage(f, p.id));
      changed(onChange); draw();
    }, "add-tile");
    tile.style.display = "contents";
    wrap.append(tile);
  };
  draw();
  return h("div", { class: "f" },
    h("span", {}, "Фотографії"),
    wrap,
    h("small", {}, "Перше фото — головне на картці. Рекомендовано горизонтальні 4:3. Великі фото автоматично стискаються."),
    h("div", {}, h("button", {
      class: "link", type: "button",
      onclick: () => {
        const path = prompt("Шлях до фото, яке вже лежить у папці сайту:", "images/");
        if (path && path.trim() !== "images/") { p.images.push(path.trim()); changed(onChange); draw(); }
      },
    }, "додати за шляхом до файлу")));
}

/* =========================================================
   ВКЛАДКИ
   ========================================================= */
const box = (title, ...kids) => h("div", { class: "box" }, title && h("h3", {}, title), h("div", { class: "stack" }, kids));
const head = (title, lead) => [h("h2", {}, title), lead && h("p", { class: "panel__lead" }, lead)];

const TABS = {
  general() {
    return [
      head("Загальне та контакти", "Назва майстерні, контакти й посилання на соцмережі. Вони показуються в шапці, блоці контактів і футері."),
      box("Майстерня",
        field("Назва", data.brand, "name"),
        field("Короткий опис у футері", data.brand, "tagline", { multiline: true, rows: 2 }),
        field("Підпис унизу сторінки", data.brand, "footerNote")),
      box("Контакти",
        h("div", { class: "grid2" },
          field("Телефон", data.contacts, "phone", { placeholder: "+38 (0__) ___-__-__" }),
          field("Електронна пошта", data.contacts, "email", { type: "email" })),
        field("Адреса майстерні", data.contacts, "address", { hint: "Залиште порожнім, щоб не показувати." })),
      box("Соцмережі та месенджери",
        listEditor(data.socials, (s) => h("div", { class: "grid2" },
          field("Назва", s, "label", { placeholder: "Instagram" }),
          field("Посилання", s, "url", { placeholder: "https://instagram.com/…" })),
          () => ({ label: "", url: "" }), "Додати посилання")),
      box("Блок «Напишіть майстру»",
        field("Заголовок", data.contact, "title"),
        field("Текст", data.contact, "text", { multiline: true, rows: 3 })),
    ];
  },

  hero() {
    return [
      head("Головний екран", "Перше, що бачить відвідувач."),
      box(null,
        field("Надпис над заголовком", data.hero, "eyebrow"),
        field("Заголовок", data.hero, "title", { multiline: true, rows: 2, hint: "*слово* — виділити мідним курсивом; новий рядок — перенос." }),
        field("Опис", data.hero, "lead", { multiline: true, rows: 4 }),
        imageField("Фото", data.hero, "image", "hero", "Рекомендовано вертикальне 4:5, близько 1200×1500 px.")),
      box("Цифри під описом",
        listEditor(data.hero.facts, (f) => h("div", { class: "grid2" },
          field("Значення", f, "value", { placeholder: "100%" }),
          field("Підпис", f, "label", { placeholder: "натуральна шкіра" })),
          () => ({ value: "", label: "" }), "Додати пункт")),
    ];
  },

  products() {
    const list = h("div", {});
    const drawList = () => {
      list.innerHTML = "";
      data.products.forEach((p, i) => list.append(productEditor(p, i, drawList)));
    };
    drawList();
    return [
      head("Каталог товарів", "Додавайте, змінюйте й упорядковуйте вироби. Порядок тут — це порядок на сайті."),
      box("Заголовок розділу",
        field("Заголовок", data.catalog, "title"),
        field("Опис", data.catalog, "lead", { multiline: true, rows: 2 })),
      h("div", { class: "toolbar" },
        h("b", {}, `Товарів: ${data.products.length}`),
        h("button", {
          class: "abtn", onclick: () => {
            const p = {
              id: "item-" + Date.now().toString(36), type: "cardholder", title: "Новий виріб", desc: "",
              capacity: [], price: 0, badge: "", images: [], colors: data.colors.slice(0, 3).map((c) => c.id), hidden: false,
            };
            data.products.push(p);
            openProducts.add(p.id);
            changed();
            render();
          },
        }, "+ Додати товар")),
      list,
    ];
  },

  colors() {
    const usage = (id) => data.products.filter((p) => p.colors.includes(id)).length;
    return [
      head("Кольори шкіри", "Палітра, з якої обираються кольори для кожного товару. Колір кружечка на сайті береться звідси."),
      box(null,
        listEditor(data.colors, (c) => {
          const picker = h("input", { type: "color", value: c.hex || "#8C5230" });
          picker.addEventListener("input", () => { c.hex = picker.value; changed(); });
          return h("div", { class: "color-row" },
            picker,
            field("Назва кольору", c, "name"),
            h("small", { class: "p-meta" }, `у товарах: ${usage(c.id)}`));
        },
        () => ({ id: "c-" + Date.now().toString(36), name: "Новий колір", hex: "#7A5A40" }),
        "Додати колір",
        (removed) => data.products.forEach((p) => (p.colors = p.colors.filter((id) => id !== removed.id))))),
    ];
  },

  craft() {
    return [
      head("Про шкіру та шви"),
      box(null,
        field("Заголовок", data.craft, "title"),
        imageField("Фото", data.craft, "image", "craft", "Рекомендовано квадрат, близько 1200×1200 px.")),
      box("Пункти",
        listEditor(data.craft.items, (it) => [
          field("Заголовок", it, "title"),
          field("Текст", it, "text", { multiline: true, rows: 3 }),
        ], () => ({ title: "", text: "" }), "Додати пункт")),
    ];
  },

  faq() {
    return [
      head("Часті запитання", "Акордеон на сайті. Відповідь — простим текстом."),
      box(null,
        listEditor(data.faq, (f) => [
          field("Запитання", f, "q"),
          field("Відповідь", f, "a", { multiline: true, rows: 4 }),
        ], () => ({ q: "", a: "" }), "Додати запитання")),
    ];
  },

  help() {
    const fsOk = "showDirectoryPicker" in window;
    return [
      head("Як зберігати зміни"),
      h("div", { class: "box help" },
        h("h3", {}, "Основний спосіб — публікація через GitHub (з будь-якого комп'ютера)"),
        h("ol", {},
          h("li", {}, "Відкрийте адмінку на сайті: ", h("code", {}, "адреса-сайту/admin.html"), "."),
          h("li", {}, "Натисніть «Підключити GitHub» і вставте токен доступу, який дав власник сайту. Це потрібно один раз на кожному браузері."),
          h("li", {}, "Редагуйте. Нові фото одразу завантажуються на GitHub."),
          h("li", {}, "Натисніть «Опублікувати» — Cloudflare автоматично перезбере сайт за 1–2 хвилини. Якщо зміни не видно, оновіть сторінку з Ctrl+F5.")),
        h("p", {}, h("b", {}, "Для власника: як видати токен. "),
          "GitHub → Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token. ",
          "Repository access: Only select repositories → цей репозиторій. Permissions → Contents: Read and write. ",
          "Скопіюйте токен і передайте помічнику. Відкликати доступ можна будь-коли, видаливши токен."),
        h("h3", {}, "Запасний спосіб — запис у папку на комп'ютері (Chrome або Edge)"),
        h("ol", {},
          h("li", {}, "Натисніть угорі «Підключити папку сайту» і виберіть папку, де лежить index.html."),
          h("li", {}, "Редагуйте. Нові фото одразу записуються в папку images/."),
          h("li", {}, "Натисніть «Зберегти зміни» (або Ctrl+S) — оновиться файл ", h("code", {}, "data/site-data.js"), ".")),
        !fsOk && h("p", {}, h("b", {}, "Ваш поточний браузер цього не підтримує — відкрийте admin.html у Chrome або Edge.")),
        h("h3", {}, "Ще один запасний спосіб — завантаження файлу (будь-який браузер)"),
        h("ol", {},
          h("li", {}, "Без підключеної папки кнопка «Зберегти зміни» завантажить файл ", h("code", {}, "site-data.js"), "."),
          h("li", {}, "Замініть ним файл ", h("code", {}, "data/site-data.js"), " у папці сайту. Фото в цьому режимі вбудовуються прямо у файл.")),
        h("p", {}, "Після запасних способів оновлені ", h("code", {}, "data/site-data.js"), " і папку ", h("code", {}, "images/"), " треба самостійно завантажити на GitHub."),
        h("h3", {}, "Перегляд"),
        h("p", {}, "«Переглянути сайт» відкриває сторінку з вашими поточними змінами, навіть незбереженими."),
        h("p", {}, h("b", {}, "Безпека. "), "Відкрити admin.html може будь-хто, але змінити сайт без токена неможливо. Токен зберігається лише у вашому браузері — не надсилайте його стороннім і натисніть «від'єднати» на чужому комп'ютері.")),
    ];
  },
};

/* ---------- Редактор одного товару ---------- */
function productEditor(p, i, redrawList) {
  const summaryInfo = h("div", {});
  const summaryThumb = h("div", {});
  const updateSummary = () => {
    const hex = (data.colors.find((c) => c.id === p.colors[0]) || {}).hex;
    summaryThumb.replaceChildren(thumb(p.images[0], hex));
    summaryInfo.replaceChildren(
      h("div", { class: "p-title" }, p.title || "Без назви", p.badge && h("span", { class: "tag" }, p.badge), p.hidden && h("span", { class: "tag" }, "приховано")),
      h("div", { class: "p-meta" }, `${TYPES[p.type] || p.type} · ${Number(p.price || 0).toLocaleString("uk-UA")} ₴ · фото: ${p.images.length}`));
    det.classList.toggle("p-hidden", !!p.hidden);
  };

  const stop = (fn) => (e) => { e.preventDefault(); e.stopPropagation(); fn(); };
  const det = h("details", { class: "product", open: openProducts.has(p.id) },
    h("summary", {},
      summaryThumb,
      summaryInfo,
      h("div", { class: "row__tools" },
        h("button", { class: "icon-btn", title: "Вище", disabled: i === 0, onclick: stop(() => { move(data.products, i, -1); changed(); redrawList(); }) }, "↑"),
        h("button", { class: "icon-btn", title: "Нижче", disabled: i === data.products.length - 1, onclick: stop(() => { move(data.products, i, 1); changed(); redrawList(); }) }, "↓"),
        h("button", {
          class: "icon-btn", title: "Дублювати", onclick: stop(() => {
            const copy = clone(p);
            copy.id = "item-" + Date.now().toString(36);
            copy.title += " (копія)";
            data.products.splice(i + 1, 0, copy);
            openProducts.add(copy.id);
            changed(); redrawList();
          }),
        }, "⧉"),
        h("button", {
          class: "icon-btn icon-btn--danger", title: "Видалити товар", onclick: stop(() => {
            if (!confirm(`Видалити «${p.title}»?`)) return;
            data.products.splice(i, 1);
            changed(); render();
          }),
        }, "×"))));
  det.addEventListener("toggle", () => (det.open ? openProducts.add(p.id) : openProducts.delete(p.id)));

  const typeSelect = h("select", {}, Object.entries(TYPES).map(([v, t]) => h("option", { value: v }, t)));
  typeSelect.value = p.type;
  typeSelect.addEventListener("change", () => { p.type = typeSelect.value; changed(updateSummary); });

  const chips = h("div", { class: "chips" }, data.colors.map((c) => {
    const cb = h("input", { type: "checkbox", value: c.id, checked: p.colors.includes(c.id) });
    cb.addEventListener("change", () => {
      p.colors = $$("input:checked", chips).map((x) => x.value);
      changed(updateSummary);
    });
    return h("label", { class: "chip" }, cb, h("i", { style: `--c:${c.hex}` }), c.name);
  }));

  const hiddenCb = h("input", { type: "checkbox", checked: !!p.hidden });
  hiddenCb.addEventListener("change", () => { p.hidden = hiddenCb.checked; changed(updateSummary); });

  det.append(h("div", { class: "product__body" },
    h("div", { class: "grid2" },
      field("Назва", p, "title", { refresh: updateSummary }),
      h("label", { class: "f" }, h("span", {}, "Тип виробу"), typeSelect)),
    field("Опис", p, "desc", { multiline: true, rows: 2 }),
    h("div", { class: "grid2" },
      field("Ціна, ₴", p, "price", { type: "number", min: 0, step: 10, refresh: updateSummary }),
      field("Мітка на фото", p, "badge", { placeholder: "Хіт, Новинка…", hint: "Порожньо — без мітки.", refresh: updateSummary })),
    linesField("Місткість", p, "capacity", "Кожен пункт з нового рядка, напр. «до 6 карток»."),
    h("div", { class: "f" }, h("span", {}, "Кольори шкіри"), chips,
      h("small", {}, "Перший позначений колір показується за замовчуванням. Палітру можна змінити у вкладці «Кольори шкіри».")),
    galleryEditor(p, updateSummary),
    h("label", { class: "chip", style: "justify-self:start;padding:8px 14px" }, hiddenCb, "Приховати з сайту (тимчасово немає в наявності)")));

  hiddenCb.style.display = "inline-block";
  updateSummary();
  return det;
}

function render() {
  $$("#tabs button").forEach((b) => b.classList.toggle("is-active", b.dataset.tab === currentTab));
  $("#panel").replaceChildren(...TABS[currentTab]().flat().filter(Boolean));
}

/* =========================================================
   GITHUB: публікація прямо з браузера через GitHub API
   Токен зберігається лише в цьому браузері (localStorage).
   ========================================================= */
function ghDefaults() {
  const m = location.hostname.match(/^([\w-]+)\.github\.io$/i);
  return {
    owner: m ? m[1] : "svvel49-max",
    repo: (m && location.pathname.split("/")[1]) || "Cardholder",
    branch: "main",
    token: "",
  };
}

function ghErrorText(status) {
  return {
    401: "Невірний або прострочений токен.",
    403: "У токена немає дозволу на запис (Contents: Read and write).",
    404: "Репозиторій не знайдено або токен не має до нього доступу.",
    409: "Файл щойно змінили в іншому місці — оновіть сторінку й повторіть.",
    422: "GitHub відхилив запит.",
  }[status] || `Помилка GitHub (${status}).`;
}

async function ghApi(path, opts = {}, auth = gh) {
  const r = await fetch(`https://api.github.com/repos/${auth.owner}/${auth.repo}${path}`, {
    ...opts,
    cache: "no-store",
    headers: {
      Authorization: `Bearer ${auth.token}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      ...(opts.headers || {}),
    },
  });
  if (!r.ok) {
    const e = new Error(ghErrorText(r.status));
    e.status = r.status;
    throw e;
  }
  return opts.raw ? r.text() : r.json();
}

const bytesToB64 = (bytes) => {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
};
const textToB64 = (text) => bytesToB64(new TextEncoder().encode(text));

async function ghSha(path) {
  try {
    return (await ghApi(`/contents/${path}?ref=${encodeURIComponent(gh.branch)}`)).sha;
  } catch (e) {
    if (e.status === 404) return undefined;
    throw e;
  }
}

async function ghPutFile(path, base64, message) {
  const sha = await ghSha(path);
  return ghApi(`/contents/${path}`, {
    method: "PUT",
    body: JSON.stringify({ message, content: base64, branch: gh.branch, sha }),
  });
}

/* Беремо найсвіжішу версію даних прямо з репозиторію (сайт може оновлюватися із затримкою) */
async function ghLoadLatest() {
  const text = await ghApi(`/contents/data/site-data.js?ref=${encodeURIComponent(gh.branch)}`, {
    raw: true, headers: { Accept: "application/vnd.github.raw" },
  });
  const remote = normalize(JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1)));
  original = remote;
  if (!dirty) {
    data = clone(remote);
    render();
  } else {
    toast("Завантажено актуальну версію з GitHub. Ваші незбережені зміни залишено.", false, 5000);
  }
}

function ghDialog() {
  const cfg = { ...ghDefaults(), ...(gh || {}) };
  const close = () => dlg.remove();
  const status = h("p", { class: "dlg__status" });
  const btn = h("button", { class: "abtn", type: "submit" }, "Підключити");
  const inp = (label, key, type = "text", placeholder) => {
    const i = h("input", { type, value: cfg[key] || "", placeholder, autocomplete: "off" });
    i.addEventListener("input", () => (cfg[key] = i.value.trim()));
    return h("label", { class: "f" }, h("span", {}, label), i);
  };
  const form = h("form", { class: "dlg__box stack" },
    h("h3", {}, "Підключення до GitHub"),
    h("p", { class: "p-meta" }, "Після підключення кнопка «Опублікувати» одразу оновлює сайт. Ключ (токен) видає власник сайту — див. вкладку «Як зберігати»."),
    h("div", { class: "grid2" }, inp("Власник", "owner"), inp("Репозиторій", "repo")),
    inp("Токен доступу", "token", "password", "github_pat_…"),
    status,
    h("div", { class: "btns" }, btn, h("button", { class: "abtn abtn--ghost", type: "button", onclick: close }, "Скасувати")));

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    btn.disabled = true;
    status.textContent = "Перевіряємо доступ…";
    try {
      const info = await ghApi("", {}, cfg);
      if (!info.permissions || !info.permissions.push) throw new Error(ghErrorText(403));
      cfg.branch = cfg.branch || info.default_branch || "main";
      gh = cfg;
      localStorage.setItem(GH_KEY, JSON.stringify(gh));
      close();
      renderFolder();
      await ghLoadLatest();
      toast(`Підключено до GitHub: ${gh.owner}/${gh.repo}`);
    } catch (err) {
      status.textContent = err.message === "Failed to fetch" ? "Немає зв'язку з GitHub." : err.message;
      btn.disabled = false;
    }
  });
  const dlg = h("div", { class: "dlg", onclick: (e) => e.target === dlg && close() }, form);
  document.body.append(dlg);
  $("input", form).focus();
}

function ghLogout() {
  if (!confirm("Від'єднати GitHub у цьому браузері? Токен буде видалено з браузера.")) return;
  gh = null;
  localStorage.removeItem(GH_KEY);
  renderFolder();
}

/* =========================================================
   ПАПКА САЙТУ (File System Access API, Chrome/Edge)
   ========================================================= */
function idb(mode, fn) {
  return new Promise((res, rej) => {
    const r = indexedDB.open("lw-admin", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("kv");
    r.onerror = () => rej(r.error);
    r.onsuccess = () => {
      const tx = r.result.transaction("kv", mode);
      const req = fn(tx.objectStore("kv"));
      tx.oncomplete = () => res(req && req.result);
      tx.onerror = () => rej(tx.error);
    };
  });
}
const idbGet = (k) => idb("readonly", (s) => s.get(k));
const idbSet = (k, v) => idb("readwrite", (s) => s.put(v, k));

async function hasPerm(request) {
  if (!dirHandle) return false;
  const opts = { mode: "readwrite" };
  if ((await dirHandle.queryPermission(opts)) === "granted") return (dirGranted = true);
  if (request) dirGranted = (await dirHandle.requestPermission(opts)) === "granted";
  renderFolder();
  return dirGranted;
}

async function writeFile(dir, name, content) {
  const fh = await dir.getFileHandle(name, { create: true });
  const w = await fh.createWritable();
  await w.write(content);
  await w.close();
}

async function connectFolder() {
  try {
    const handle = await window.showDirectoryPicker({ id: "lw-site", mode: "readwrite" });
    let looksRight = true;
    try { await handle.getFileHandle("index.html"); } catch { looksRight = false; }
    if (!looksRight && !confirm("У цій папці немає index.html — схоже, це не папка сайту. Все одно використати її?")) return;
    dirHandle = handle;
    dirGranted = true;
    await idbSet("dir", handle);
    renderFolder();
    toast(`Папку «${handle.name}» підключено`);
  } catch (e) {
    if (e.name !== "AbortError") toast("Не вдалося підключити папку: " + e.message, true);
  }
}

function renderFolder() {
  const el = $("#folderBox");
  $("#saveBtn").textContent = gh ? "Опублікувати" : "Зберегти зміни";
  const ghBtn = h("button", { class: "abtn abtn--ghost", onclick: ghDialog }, "Підключити GitHub");
  // На сайті в інтернеті (Cloudflare, GitHub Pages) запис у папку не має сенсу — лише GitHub
  const onGithubPages = location.protocol.startsWith("http") && !/^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  if (gh) {
    el.replaceChildren(h("span", { class: "dot dot--ok" }), "GitHub: ", h("b", {}, `${gh.owner}/${gh.repo}`),
      h("button", { class: "link", onclick: ghLogout }, "від'єднати"));
  } else if (onGithubPages || !("showDirectoryPicker" in window)) {
    el.replaceChildren(ghBtn, h("span", {}, "щоб публікувати зміни на сайті"));
  } else if (dirHandle && dirGranted) {
    el.replaceChildren(h("span", { class: "dot dot--ok" }), "Папка сайту: ", h("b", {}, dirHandle.name),
      h("button", { class: "link", onclick: connectFolder }, "змінити"));
  } else if (dirHandle) {
    el.replaceChildren(h("button", { class: "abtn abtn--ghost", onclick: () => hasPerm(true) }, `Відновити доступ до папки «${dirHandle.name}»`));
  } else {
    el.replaceChildren(h("button", { class: "abtn abtn--ghost", onclick: connectFolder }, "📁 Підключити папку сайту"), "або", ghBtn);
  }
}

/* Фото, додані до підключення папки (data-URL), переносимо у файли images/ */
async function externalizeImages() {
  const toFile = async (src, base) => (src && src.startsWith("data:") ? writeImage(await (await fetch(src)).blob(), base) : src);
  data.hero.image = await toFile(data.hero.image, "hero");
  data.craft.image = await toFile(data.craft.image, "craft");
  for (const p of data.products) {
    for (let i = 0; i < p.images.length; i++) p.images[i] = await toFile(p.images[i], p.id);
  }
}

/* =========================================================
   ЗБЕРЕЖЕННЯ
   ========================================================= */
const serialize = () =>
  "/* Дані сайту. Цей файл редагується через admin.html — вручну змінювати не обов'язково. */\n" +
  "window.SITE_DATA = " + JSON.stringify(data, null, 2) + ";\n";

function download(name, text) {
  const a = h("a", { href: URL.createObjectURL(new Blob([text], { type: "text/javascript" })), download: name });
  document.body.append(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

async function save() {
  const btn = $("#saveBtn");
  btn.disabled = true;
  try {
    if (gh) {
      btn.textContent = "Публікуємо…";
      await externalizeImages();
      await ghPutFile("data/site-data.js", textToB64(serialize()), "Оновлення вмісту сайту через адмін-панель");
      original = clone(data);
      localStorage.removeItem(DRAFT_KEY);
      dirty = false;
      $("#draftBanner").hidden = true;
      render();
      toast("Опубліковано ✓ Сайт оновиться протягом кількох хвилин.", false, 6000);
    } else if (dirHandle && (await hasPerm(true))) {
      await externalizeImages();
      const dataDir = await dirHandle.getDirectoryHandle("data", { create: true });
      await writeFile(dataDir, "site-data.js", serialize());
      original = clone(data);
      localStorage.removeItem(DRAFT_KEY);
      dirty = false;
      $("#draftBanner").hidden = true;
      render();
      toast("Збережено в папку сайту ✓");
    } else {
      saveDraftNow();
      download("site-data.js", serialize());
      dirty = false;
      toast("Файл site-data.js завантажено. Замініть ним data/site-data.js у папці сайту.", false, 7000);
    }
    updateStatus();
  } catch (e) {
    console.error(e);
    toast("Помилка збереження: " + e.message, true, 6000);
  } finally {
    btn.disabled = false;
    btn.textContent = gh ? "Опублікувати" : "Зберегти зміни";
  }
}

/* =========================================================
   СТАРТ
   ========================================================= */
async function init() {
  // Незбережена чернетка з минулого разу
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (raw && raw !== JSON.stringify(original)) {
      data = normalize(JSON.parse(raw));
      dirty = true;
      $("#draftBanner").hidden = false;
    }
  } catch { /* пошкоджена чернетка — ігноруємо */ }

  $("#discardDraft").addEventListener("click", () => {
    if (!confirm("Відкинути незбережені зміни й повернутися до збереженої версії?")) return;
    data = clone(original);
    localStorage.removeItem(DRAFT_KEY);
    dirty = false;
    $("#draftBanner").hidden = true;
    updateStatus();
    render();
  });

  $("#tabs").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-tab]");
    if (!b) return;
    currentTab = b.dataset.tab;
    render();
    window.scrollTo(0, 0);
  });

  $("#saveBtn").addEventListener("click", save);
  document.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") { e.preventDefault(); save(); }
  });

  // Перегляд показує поточну чернетку
  $('a[href^="index.html?preview"]').addEventListener("click", saveDraftNow);

  window.addEventListener("beforeunload", (e) => {
    if (dirty) { saveDraftNow(); e.preventDefault(); e.returnValue = ""; }
  });

  if (!window.SITE_DATA) toast("Не знайдено data/site-data.js — перевірте, що admin.html лежить у папці сайту.", true, 8000);

  render();
  updateStatus();

  // Підключений раніше GitHub: підтягуємо найсвіжіші дані
  if (gh) {
    renderFolder();
    ghLoadLatest().catch((e) => toast("Не вдалося завантажити дані з GitHub: " + e.message, true, 7000));
    return;
  }

  // Відновлюємо підключену раніше папку
  if ("showDirectoryPicker" in window) {
    try {
      dirHandle = (await idbGet("dir")) || null;
      if (dirHandle) dirGranted = (await dirHandle.queryPermission({ mode: "readwrite" })) === "granted";
    } catch { dirHandle = null; }
  }
  renderFolder();
}

init();
