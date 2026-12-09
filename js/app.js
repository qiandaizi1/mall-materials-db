/* ==========================================================================
   中国商场美陈材料、制作工艺及价格查询数据库 - Core Application
   Zero external dependencies · 100% offline · Sandbox-safe
   ========================================================================== */
(function () {
  "use strict";

  const STORAGE_KEY = "cn_mall_vm_db_user_v2";
  const CATEGORIES = [
    "雕塑造型", "广告板材", "木工材料", "金属材料", "布艺材料",
    "花艺材料", "广告画面", "纸艺材料", "灯光材料", "特殊材料",
    "充气装置", "互动装置", "地面装饰", "新型及小众材料"
  ];

  /* ---------------- Safe Storage ---------------- */
  const memStore = {};
  function readStore(key, fallback) {
    try {
      const raw = window.localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) {
      return memStore[key] !== undefined ? memStore[key] : fallback;
    }
  }
  function writeStore(key, val) {
    memStore[key] = val;
    try {
      window.localStorage.setItem(key, JSON.stringify(val));
    } catch (e) {
      showToast("本地存储空间不足或受限，当前修改已暂存在内存，建议导出 JSON 备份。");
    }
  }

  /* ---------------- State ---------------- */
  const defaultUserData = {
    theme: "light",
    favorites: [],
    compare: [],
    recent: [],
    customMaterials: [],
    overrides: {}, // id -> { price_min, price_max, processed, source, notes, extraImages: [] }
    budget: {
      projectName: "2026购物中心中庭美陈落地报价单",
      client: "",
      date: new Date().toISOString().slice(0, 10),
      install: 3500,
      transport: 1800,
      dismantle: 2000,
      mgmtRate: 8,
      taxRate: 6,
      profitRate: 20,
      items: [
        { uid: "B1", matId: "M001", name: "手糊玻璃钢（FRP常规型）", spec: "主IP雕塑展开面积", unit: "元/㎡", qty: 12, waste: 5, unitPrice: 980, processFee: 1200, laborFee: 800 },
        { uid: "B2", matId: "M019", name: "PVC雪弗板（高密安迪板）", spec: "15mm CNC镂空造型板", unit: "元/㎡", qty: 24, waste: 10, unitPrice: 120, processFee: 600, laborFee: 400 },
        { uid: "B3", matId: "M219", name: "木制基础地台（3-50cm）", spec: "中庭主景承重地台", unit: "元/㎡", qty: 36, waste: 5, unitPrice: 100, processFee: 500, laborFee: 1200 }
      ]
    }
  };

  let userData = Object.assign({}, defaultUserData, readStore(STORAGE_KEY, {}));
  userData.budget = Object.assign({}, defaultUserData.budget, userData.budget || {});
  if (!Array.isArray(userData.favorites)) userData.favorites = [];
  if (!Array.isArray(userData.compare)) userData.compare = [];
  if (!Array.isArray(userData.recent)) userData.recent = [];
  if (!Array.isArray(userData.customMaterials)) userData.customMaterials = [];
  if (!userData.overrides) userData.overrides = {};

  function saveUserData() {
    writeStore(STORAGE_KEY, userData);
    updateNavBadges();
  }

  /* ---------------- Data Accessors ---------------- */
  const BASE_MATERIALS = Array.isArray(window.DB_MATERIALS) ? window.DB_MATERIALS : [];
  const BASE_COMBINATIONS = Array.isArray(window.DB_COMBINATIONS) ? window.DB_COMBINATIONS : [];
  const BASE_PROCESSES = Array.isArray(window.DB_PROCESSES) ? window.DB_PROCESSES : [];
  const BASE_CASES = Array.isArray(window.DB_CASES) ? window.DB_CASES : [];

  function getAllMaterials() {
    const merged = BASE_MATERIALS.map((m) => applyOverride(m));
    const customs = userData.customMaterials.map((m) => applyOverride(m));
    return customs.concat(merged);
  }

  function applyOverride(m) {
    const ov = userData.overrides[m.id];
    if (!ov) return m;
    const clone = Object.assign({}, m);
    clone.prices = Object.assign({}, m.prices || {});
    if (ov.price_min !== undefined) clone.prices.price_min = ov.price_min;
    if (ov.price_max !== undefined) clone.prices.price_max = ov.price_max;
    if (ov.processed) clone.prices.processed = ov.processed;
    if (ov.source) clone.prices.source = ov.source;
    if (ov.notes !== undefined) clone.user_notes = ov.notes;
    if (Array.isArray(ov.extraImages) && ov.extraImages.length) {
      clone.images = (m.images || []).concat(ov.extraImages);
      clone.image_status = "已配实图";
    }
    return clone;
  }

  function findMaterialById(id) {
    return getAllMaterials().find((m) => m.id === id);
  }

  /* ---------------- UI State ---------------- */
  const state = {
    tab: "materials",
    viewMode: "grid", // grid | masonry | table
    page: 1,
    pageSize: 48,
    filtersOpen: false,
    mat: {
      q: "",
      category: "",
      indoor: "",
      texture: "",
      process: "",
      scenario: "",
      unit: "",
      priceType: "",
      priceMin: "",
      priceMax: "",
      cost: "",
      freq: "",
      complexity: "",
      leadTime: "",
      cycle: "",
      imageStatus: "",
      luminous: false,
      transparent: false,
      soft: false,
      hasImg: true,
      sort: "default"
    },
    combo: { q: "", cat: "", cost: "" },
    proc: { q: "", cat: "" },
    kase: { q: "", theme: "" },
    lightbox: { images: [], idx: 0 }
  };

  /* ---------------- Helpers ---------------- */
  const $ = (id) => document.getElementById(id);

  function esc(str) {
    if (str === null || str === undefined) return "";
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function imageStatusShort(status) {
    const s = String(status || "");
    if (!s) return "待补图";
    if (s.includes("AI生成")) return "AI示意图";
    if (s.includes("独占参考图")) return "来源待核验";
    if (s.includes("真实")) return "真实来源图";
    if (s.includes("共享")) return "共享参考图";
    if (s.includes("待补")) return "待补专属图";
    return s.length > 12 ? s.slice(0, 12) + "…" : s;
  }

  function showToast(msg) {
    const wrap = $("toastContainer");
    if (!wrap) return;
    const el = document.createElement("div");
    el.className = "toast";
    el.textContent = msg;
    wrap.appendChild(el);
    setTimeout(() => {
      el.style.opacity = "0";
      el.style.transition = "opacity 0.25s ease";
      setTimeout(() => el.remove(), 260);
    }, 2600);
  }

  function formatPriceRange(p) {
    if (!p) return "待询价";
    if (p.price_min !== null && p.price_min !== undefined && p.price_min !== "") {
      const min = Number(p.price_min);
      const max = p.price_max !== null && p.price_max !== undefined && p.price_max !== "" ? Number(p.price_max) : min;
      if (!Number.isNaN(min)) {
        return min === max ? `¥${min}` : `¥${min} - ¥${max}`;
      }
    }
    return "待询价";
  }

  function renderCostDots(level) {
    const n = Math.max(1, Math.min(10, Number(level) || 5));
    const cls = n >= 8 ? "vhigh" : n >= 6 ? "high" : "filled";
    let html = '<span class="cost-dots" title="相对成本指数 ' + n + '/10">';
    for (let i = 1; i <= 10; i++) {
      html += `<span class="cost-dot ${i <= n ? cls : ""}"></span>`;
    }
    html += `</span> <span style="font-size:11.5px;font-weight:600;">${n}/10</span>`;
    return html;
  }

  function renderStars(val, max) {
    const n = Math.max(0, Math.min(max || 5, Number(val) || 0));
    return "★".repeat(n) + "☆".repeat((max || 5) - n);
  }

  function parseLeadDays(str) {
    if (!str) return 999;
    const m = String(str).match(/(\d+)/);
    return m ? parseInt(m[1], 10) : 7;
  }

  function renderNoPhotoBlock(code, label, query) {
    const q = encodeURIComponent(query || label || code);
    return `
      <div class="no-photo-box">
        <span class="no-photo-code">${esc(code)}</span>
        <div class="no-photo-title">待补专属实拍图</div>
        <div class="no-photo-hint">${esc(label || "暂无对应实物照片 · 可上传本地实拍")}</div>
        <a class="no-photo-search" href="https://www.bing.com/images/search?q=${q}" target="_blank" rel="noopener noreferrer">在线查找实拍参考图 ↗</a>
      </div>
    `;
  }

  /* ---------------- Theme & Nav ---------------- */
  function applyTheme() {
    document.documentElement.setAttribute("data-theme", userData.theme || "light");
    const btn = $("btnTheme");
    if (btn) btn.textContent = userData.theme === "dark" ? "浅色" : "深色";
  }

  function updateNavBadges() {
    const allM = getAllMaterials();
    $("navCountMaterials").textContent = allM.length;
    $("navCountCombos").textContent = BASE_COMBINATIONS.length;
    $("navCountProcesses").textContent = BASE_PROCESSES.length;
    $("navCountCases").textContent = BASE_CASES.length;
    $("navCountBudget").textContent = userData.budget.items.length;
    $("navCountFav").textContent = userData.favorites.length + (userData.compare.length ? "/" + userData.compare.length : "");
  }

  function switchTab(tabName) {
    state.tab = tabName;
    document.querySelectorAll(".nav-tab").forEach((b) => {
      b.classList.toggle("active", b.dataset.tab === tabName);
    });
    document.querySelectorAll(".tab-view").forEach((s) => {
      s.style.display = s.id === "view-" + tabName ? "block" : "none";
    });
    if (tabName === "materials") renderMaterials();
    else if (tabName === "combinations") renderCombinations();
    else if (tabName === "processes") renderProcesses();
    else if (tabName === "cases") renderCases();
    else if (tabName === "budget") renderBudget();
    else if (tabName === "workspace") renderWorkspace();
  }

  /* ---------------- Populate Dynamic Filter Dropdowns ---------------- */
  function populateFilterOptions() {
    const all = getAllMaterials();

    const textures = Array.from(new Set(all.map((m) => m.texture).filter(Boolean))).sort();
    $("fTexture").innerHTML = '<option value="">全部质感</option>' + textures.map((t) => `<option value="${esc(t)}">${esc(t)}</option>`).join("");

    const scenarios = Array.from(new Set(all.flatMap((m) => m.scenarios || []))).sort();
    $("fScenario").innerHTML = '<option value="">全部场景</option>' + scenarios.map((s) => `<option value="${esc(s)}">${esc(s)}</option>`).join("");

    const units = Array.from(new Set(all.map((m) => m.prices && m.prices.unit).filter(Boolean))).sort();
    $("fUnit").innerHTML = '<option value="">全部单位</option>' + units.map((u) => `<option value="${esc(u)}">${esc(u)}</option>`).join("");

    const cycles = Array.from(new Set(all.map((m) => m.display_cycle).filter(Boolean))).sort();
    $("fCycle").innerHTML = '<option value="">全部展示周期</option>' + cycles.map((c) => `<option value="${esc(c)}">${esc(c)}</option>`).join("");

    $("edCategory").innerHTML = CATEGORIES.map((c) => `<option value="${esc(c)}">${esc(c)}</option>`).join("");

    const comboCats = Array.from(new Set(BASE_COMBINATIONS.map((c) => c.category_tag).filter(Boolean))).sort();
    $("comboCat").innerHTML = '<option value="">全部搭配类型</option>' + comboCats.map((c) => `<option value="${esc(c)}">${esc(c)}</option>`).join("");

    const procCats = Array.from(new Set(BASE_PROCESSES.map((p) => p.category).filter(Boolean))).sort();
    $("procCat").innerHTML = '<option value="">全部工艺大类</option>' + procCats.map((c) => `<option value="${esc(c)}">${esc(c)}</option>`).join("");

    const themes = Array.from(new Set(BASE_CASES.map((k) => k.theme).filter(Boolean)));
    $("caseTheme").innerHTML = '<option value="">全部 ' + themes.length + ' 个美陈主题</option>' + themes.map((t) => `<option value="${esc(t)}">${esc(t)}</option>`).join("");
  }

  /* ---------------- KPI Strip & Category Pills ---------------- */
  function renderKPIAndCategories() {
    const all = getAllMaterials();
    const withImg = all.filter((m) => m.images && m.images.length > 0).length;
    const priced = all.filter((m) => m.prices && m.prices.price_min !== null && m.prices.price_min !== undefined).length;
    const publicPriced = all.filter((m) => m.prices && (m.prices.price_type === "公开报价" || m.prices.price_type === "电商参考")).length;

    $("kpiStrip").innerHTML = `
      <div class="kpi-card">
        <div class="kpi-label">收录美陈材料总数</div>
        <div class="kpi-val">${all.length} <span style="font-size:13px;font-weight:500;color:var(--text-muted);">种</span></div>
        <div class="kpi-sub">覆盖 ${CATEGORIES.length} 大商业美陈分类</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">材质/场景参考图覆盖</div>
        <div class="kpi-val">${withImg} <span style="font-size:13px;font-weight:500;color:var(--text-muted);">(${((withImg / Math.max(1, all.length)) * 100).toFixed(1)}%)</span></div>
        <div class="kpi-sub">56 张无水印专属材质/场景图精准对应 · 支持本地上传实拍</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">有效参考报价条目</div>
        <div class="kpi-val">${priced} <span style="font-size:13px;font-weight:500;color:var(--text-muted);">/ ${all.length}</span></div>
        <div class="kpi-sub">含 ${publicPriced} 条公开/电商实采报价</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">材料搭配 / 工艺 / 案例</div>
        <div class="kpi-val">${BASE_COMBINATIONS.length} / ${BASE_PROCESSES.length} / ${BASE_CASES.length}</div>
        <div class="kpi-sub">全链路落地与 3D 渲染参数参考</div>
      </div>
    `;

    const counts = {};
    all.forEach((m) => { counts[m.category] = (counts[m.category] || 0) + 1; });

    let pills = `<button class="cat-pill ${state.mat.category === "" ? "active" : ""}" data-cat="">全部分类 (${all.length})</button>`;
    CATEGORIES.forEach((cat) => {
      pills += `<button class="cat-pill ${state.mat.category === cat ? "active" : ""}" data-cat="${esc(cat)}">${esc(cat)} (${counts[cat] || 0})</button>`;
    });
    $("categoryBar").innerHTML = pills;
  }

  /* ---------------- Filtering & Sorting Materials ---------------- */
  function getFilteredMaterials() {
    const f = state.mat;
    const isPriceSort = f.sort === "price_asc" || f.sort === "price_desc";

    // 同单位比价保护：当按价格排序且用户未选单位时，自动锁定元/㎡
    let activeUnit = f.unit;
    const noticeEl = $("priceSortNotice");
    if (isPriceSort) {
      if (!activeUnit) {
        activeUnit = "元/㎡";
        f.unit = activeUnit;
        $("fUnit").value = activeUnit;
      }
      noticeEl.style.display = "flex";
      noticeEl.innerHTML = `
        <span><strong>同单位比价规则已生效：</strong>当前仅对计价单位为 <strong>${esc(activeUnit)}</strong>${f.priceType ? " · " + esc(f.priceType) : ""} 的已定价材料进行价格排序（不同计价单位不跨口径比较）。</span>
        <span style="display:flex;gap:6px;align-items:center;">
          <button class="btn btn-sm" id="btnSwitchUnitSqm">元/㎡</button>
          <button class="btn btn-sm" id="btnSwitchUnitM">元/m</button>
          <button class="btn btn-sm" id="btnSwitchUnitSheet">元/张</button>
          <button class="btn btn-sm" id="btnSwitchUnitPc">元/件</button>
        </span>
      `;
      const bindU = (id, u) => {
        const b = $(id);
        if (b) b.onclick = () => { state.mat.unit = u; $("fUnit").value = u; state.page = 1; renderMaterials(); };
      };
      bindU("btnSwitchUnitSqm", "元/㎡");
      bindU("btnSwitchUnitM", "元/m");
      bindU("btnSwitchUnitSheet", "元/张");
      bindU("btnSwitchUnitPc", "元/件");
    } else {
      noticeEl.style.display = "none";
    }

    const q = f.q.trim().toLowerCase();
    const list = getAllMaterials().filter((m) => {
      if (f.category && m.category !== f.category) return false;
      if (f.indoor) {
        const io = m.indoor_outdoor || "";
        if (f.indoor === "室内外通用" && !io.includes("室内外通用")) return false;
        if (f.indoor === "室内" && !(io.includes("仅室内") || io.includes("室内为主"))) return false;
        if (f.indoor === "室外" && !(io.includes("室外为主") || io.includes("仅室外"))) return false;
      }
      if (f.texture && m.texture !== f.texture) return false;
      if (f.process) {
        const txt = `${m.process_flow || ""} ${m.surface_finish || ""} ${m.name_zh || ""}`;
        if (!txt.toLowerCase().includes(f.process.toLowerCase())) return false;
      }
      if (f.scenario && !(m.scenarios || []).includes(f.scenario)) return false;
      if (activeUnit && (!m.prices || m.prices.unit !== activeUnit)) return false;
      if (f.priceType && (!m.prices || m.prices.price_type !== f.priceType)) return false;
      if (f.priceMin !== "") {
        const pmax = m.prices && m.prices.price_max !== null ? Number(m.prices.price_max) : -1;
        if (pmax < Number(f.priceMin)) return false;
      }
      if (f.priceMax !== "") {
        const pmin = m.prices && m.prices.price_min !== null ? Number(m.prices.price_min) : 99999999;
        if (pmin > Number(f.priceMax)) return false;
      }
      if (f.cost) {
        const [lo, hi] = f.cost.split("-").map(Number);
        const ci = Number(m.cost_index) || 0;
        if (ci < lo || ci > hi) return false;
      }
      if (f.freq && Number(m.frequency) !== Number(f.freq)) return false;
      if (f.complexity && Number(m.complexity) !== Number(f.complexity)) return false;
      if (f.leadTime) {
        const d = parseLeadDays(m.lead_time);
        if (f.leadTime === "fast" && d > 3) return false;
        if (f.leadTime === "mid" && (d < 4 || d > 7)) return false;
        if (f.leadTime === "long" && (d < 8 || d > 15)) return false;
        if (f.leadTime === "xlong" && d <= 15) return false;
      }
      if (f.cycle && m.display_cycle !== f.cycle) return false;
      if (f.imageStatus && m.image_status !== f.imageStatus) return false;
      if (f.luminous && !m.is_luminous) return false;
      if (f.transparent && !m.is_transparent) return false;
      if (f.soft && !m.is_soft) return false;
      if (f.hasImg && (!m.images || m.images.length === 0)) return false;
      if (isPriceSort && (!m.prices || m.prices.price_min === null || m.prices.price_min === undefined)) return false;

      if (q) {
        const hay = [
          m.id, m.name_zh, m.name_en, m.aliases, m.category, m.sub_category,
          m.specs, m.process_flow, m.surface_finish, m.recommended_combos,
          m.pros, m.cons, m.fire_rating, m.texture, (m.scenarios || []).join(" "),
          (m.styles || []).join(" "), m.render_3dsmax, m.render_blender, m.user_notes || ""
        ].join(" ").toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      if (f.sort === "default") {
        const ai = a.images && a.images.length ? 1 : 0;
        const bi = b.images && b.images.length ? 1 : 0;
        if (bi !== ai) return bi - ai;
        return (b.frequency || 0) - (a.frequency || 0);
      }
      if (f.sort === "freq_desc") return (b.frequency || 0) - (a.frequency || 0);
      if (f.sort === "price_asc") return (Number(a.prices.price_min) || 0) - (Number(b.prices.price_min) || 0);
      if (f.sort === "price_desc") return (Number(b.prices.price_max || b.prices.price_min) || 0) - (Number(a.prices.price_max || a.prices.price_min) || 0);
      if (f.sort === "cost_asc") return (a.cost_index || 0) - (b.cost_index || 0);
      if (f.sort === "cost_desc") return (b.cost_index || 0) - (a.cost_index || 0);
      if (f.sort === "complexity_desc") return (b.complexity || 0) - (a.complexity || 0);
      if (f.sort === "durability_desc") return (b.durability || 0) - (a.durability || 0);
      return 0;
    });

    return list;
  }

  /* ---------------- Render Materials ---------------- */
  function buildMaterialCardHTML(m) {
    const hasImg = m.images && m.images.length > 0;
    const isFav = userData.favorites.includes(m.id);
    const isCmp = userData.compare.includes(m.id);
    const pType = (m.prices && m.prices.price_type) || "待询价";
    const pBadgeClass = pType === "公开报价" || pType === "电商参考" ? "badge-verified" : pType === "待询价" ? "badge-pending" : "badge-neutral";

    return `
      <article class="mat-card" data-mid="${esc(m.id)}">
        <div class="card-media" data-open-mat="${esc(m.id)}">
          ${hasImg
            ? `<img src="${esc(m.images[0].src)}" alt="${esc(m.name_zh)}" loading="lazy" />`
            : renderNoPhotoBlock(m.id, `${m.category} · ${m.texture || ""}`, m.name_zh)}
          <div class="media-badges">
            <span class="badge badge-glass">${esc(m.category)}</span>
            ${hasImg ? `<span class="badge badge-glass">${esc(imageStatusShort(m.image_status))}</span>` : `<span class="badge badge-pending">${esc(imageStatusShort(m.image_status || "待补图"))}</span>`}
          </div>
        </div>
        <div class="card-body">
          <div class="card-head" data-open-mat="${esc(m.id)}">
            <div style="min-width:0;">
              <h3 class="card-title">${esc(m.name_zh)}</h3>
              <div class="card-en">${esc(m.name_en || m.aliases || "")}</div>
            </div>
            <span class="badge ${pBadgeClass}" style="flex-shrink:0;">${esc(pType)}</span>
          </div>

          <div class="card-price-row">
            <div>
              <span class="price-main">${esc(formatPriceRange(m.prices))}</span>
              <span class="price-unit">${esc((m.prices && m.prices.unit) || "")}</span>
            </div>
            <div style="font-size:11.5px;color:var(--text-muted);">成本 ${m.cost_index || "-"}/10</div>
          </div>

          <div class="card-meta-tags">
            <span class="tag">${esc(m.texture || "常规质感")}</span>
            <span class="tag">${esc((m.indoor_outdoor || "").split("（")[0])}</span>
            <span class="tag">工期 ${esc(m.lead_time || "-")}</span>
            ${m.is_luminous ? '<span class="tag">发光</span>' : ""}
            ${m.is_transparent ? '<span class="tag">透明/半透</span>' : ""}
            ${m.is_soft ? '<span class="tag">柔软</span>' : ""}
          </div>

          <div class="card-spec-box">
            <div class="spec-line"><span class="spec-k">厚度</span><span class="spec-v" title="${esc(m.thickness)}">${esc(m.thickness)}</span></div>
            <div class="spec-line"><span class="spec-k">工艺</span><span class="spec-v" title="${esc(m.process_flow)}">${esc(m.process_flow)}</span></div>
            <div class="spec-line"><span class="spec-k">现场固定</span><span class="spec-v" title="${esc(m.mounting)}">${esc(m.mounting)}</span></div>
          </div>
        </div>
        <div class="card-footer">
          <button class="btn btn-sm" data-open-mat="${esc(m.id)}">详情与3D参数</button>
          <div class="card-actions">
            <button class="icon-action ${isFav ? "active" : ""}" data-fav="${esc(m.id)}" title="收藏">${isFav ? "已藏" : "收藏"}</button>
            <button class="icon-action ${isCmp ? "active" : ""}" data-cmp="${esc(m.id)}" title="横向对比">${isCmp ? "已选" : "对比"}</button>
            <button class="icon-action" data-add-budget="${esc(m.id)}" title="加入预算">+预算</button>
          </div>
        </div>
      </article>
    `;
  }

  function renderMaterials() {
    renderKPIAndCategories();
    const list = getFilteredMaterials();
    const total = list.length;
    const totalPages = Math.max(1, Math.ceil(total / state.pageSize));
    if (state.page > totalPages) state.page = totalPages;

    const start = (state.page - 1) * state.pageSize;
    const pageItems = list.slice(start, start + state.pageSize);

    const allMaterialCount = getAllMaterials().length;
    const imageMaterialCount = getAllMaterials().filter((m) => Array.isArray(m.images) && m.images.length > 0).length;
    $("resultsSummary").innerHTML = `共筛选出 <strong>${total}</strong> 种材料（当前显示第 ${total ? start + 1 : 0} - ${Math.min(total, start + state.pageSize)} 条） · 已配图 <strong>${imageMaterialCount}/${allMaterialCount}</strong>（未配图材料可关闭“只看有图片”查看）`;

    const box = $("materialsContainer");
    if (total === 0) {
      box.innerHTML = `<div class="toolbar-card" style="text-align:center;padding:40px 20px;color:var(--text-muted);">未找到符合条件的材料，请尝试放宽关键词或点击「重置」清除筛选条件。</div>`;
      $("materialsPagination").innerHTML = "";
      return;
    }

    if (state.viewMode === "table") {
      box.innerHTML = `
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>图片状态</th>
                <th>编号 / 名称</th>
                <th>分类</th>
                <th>参考价格</th>
                <th>价格来源类型</th>
                <th>相对成本</th>
                <th>使用频率(经验)</th>
                <th>厚度（几公分）</th>
                <th>现场固定方式</th>
                <th>工期</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              ${pageItems.map((m) => {
                const hasImg = m.images && m.images.length > 0;
                const isFav = userData.favorites.includes(m.id);
                const isCmp = userData.compare.includes(m.id);
                return `
                  <tr>
                    <td>
                      <div class="thumb-cell" data-open-mat="${esc(m.id)}">
                        ${hasImg ? `<img src="${esc(m.images[0].src)}" alt="${esc(m.name_zh)}" loading="lazy" />` : "待补图"}
                      </div>
                    </td>
                    <td>
                      <a href="javascript:void(0)" data-open-mat="${esc(m.id)}" style="font-weight:600;color:var(--text);">${esc(m.name_zh)}</a>
                      <div style="font-size:11.5px;color:var(--text-muted);">${esc(m.id)} · ${esc(m.aliases || m.name_en || "")}</div>
                    </td>
                    <td><span class="tag">${esc(m.category)}</span></td>
                    <td><strong>${esc(formatPriceRange(m.prices))}</strong> <span style="font-size:11px;color:var(--text-muted);">${esc((m.prices && m.prices.unit) || "")}</span></td>
                    <td><span class="badge ${(m.prices && (m.prices.price_type === "公开报价" || m.prices.price_type === "电商参考")) ? "badge-verified" : "badge-neutral"}">${esc((m.prices && m.prices.price_type) || "待询价")}</span></td>
                    <td>${renderCostDots(m.cost_index)}</td>
                    <td style="color:var(--warning);font-size:12px;">${renderStars(m.frequency, 5)}</td>
                    <td style="font-size:12px;max-width:160px;">${esc(m.thickness || "-")}</td>
                    <td style="font-size:12px;max-width:190px;">${esc(m.mounting || "-")}</td>
                    <td style="font-size:12px;">${esc(m.lead_time || "-")}</td>
                    <td>
                      <div style="display:flex;gap:4px;">
                        <button class="icon-action ${isFav ? "active" : ""}" data-fav="${esc(m.id)}">${isFav ? "已藏" : "藏"}</button>
                        <button class="icon-action ${isCmp ? "active" : ""}" data-cmp="${esc(m.id)}">${isCmp ? "已选" : "比"}</button>
                        <button class="icon-action" data-add-budget="${esc(m.id)}">+预算</button>
                      </div>
                    </td>
                  </tr>
                `;
              }).join("")}
            </tbody>
          </table>
        </div>
      `;
    } else {
      const cls = state.viewMode === "masonry" ? "cards-masonry" : "cards-grid";
      box.innerHTML = `<div class="${cls}">${pageItems.map(buildMaterialCardHTML).join("")}</div>`;
    }

    // If a remote reference image is blocked or removed, show a clear fallback instead of a broken-image icon.
    box.querySelectorAll("img").forEach((img) => {
      img.addEventListener("error", () => {
        const media = img.closest(".card-media") || img.parentElement;
        if (!media || media.querySelector(".image-load-failed")) return;
        img.style.display = "none";
        const fallback = document.createElement("div");
        fallback.className = "image-load-failed";
        fallback.innerHTML = `<strong>图片暂不可加载</strong><span>${esc(img.alt || "")}</span>`;
        media.prepend(fallback);
      }, { once: true });
    });

    // Pagination
    if (totalPages > 1) {
      let pg = `<button class="btn btn-sm" ${state.page <= 1 ? "disabled" : ""} data-page="${state.page - 1}">上一页</button>`;
      for (let i = 1; i <= totalPages; i++) {
        if (i === 1 || i === totalPages || Math.abs(i - state.page) <= 2) {
          pg += `<button class="btn btn-sm ${i === state.page ? "btn-dark" : ""}" data-page="${i}">${i}</button>`;
        } else if (Math.abs(i - state.page) === 3) {
          pg += `<span style="color:var(--text-muted);">...</span>`;
        }
      }
      pg += `<button class="btn btn-sm" ${state.page >= totalPages ? "disabled" : ""} data-page="${state.page + 1}">下一页</button>`;
      $("materialsPagination").innerHTML = pg;
    } else {
      $("materialsPagination").innerHTML = "";
    }
  }

  /* ---------------- Render Combinations ---------------- */
  function renderCombinations() {
    const q = state.combo.q.trim().toLowerCase();
    const list = BASE_COMBINATIONS.filter((c) => {
      if (state.combo.cat && c.category_tag !== state.combo.cat) return false;
      if (state.combo.cost) {
        const [lo, hi] = state.combo.cost.split("-").map(Number);
        if (c.cost_level < lo || c.cost_level > hi) return false;
      }
      if (q) {
        const hay = `${c.id} ${c.name} ${c.category_tag} ${c.scenarios} ${c.process_sequence} ${c.visual_effect} ${c.construction_notes}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    $("comboSummary").innerHTML = `共收录 <strong>${list.length}</strong> 套商业美陈实战材料搭配方案`;
    $("combosContainer").innerHTML = list.map((c) => {
      const hasImg = c.images && c.images.length > 0;
      return `
        <article class="mat-card">
          <div class="card-media" data-open-combo="${esc(c.id)}">
            ${hasImg ? `<img src="${esc(c.images[0].src)}" alt="${esc(c.name)}" loading="lazy" />` : renderNoPhotoBlock(c.id, c.category_tag, c.name)}
            <div class="media-badges">
              <span class="badge badge-glass">${esc(c.category_tag)}</span>
              <span class="badge badge-glass">成本 ${c.cost_level}/10</span>
            </div>
          </div>
          <div class="card-body">
            <div class="card-head" data-open-combo="${esc(c.id)}">
              <h3 class="card-title">${esc(c.name)}</h3>
            </div>
            <p class="card-summary"><strong>适用场景：</strong>${esc(c.scenarios)}</p>
            <p class="card-summary"><strong>视觉效果：</strong>${esc(c.visual_effect)}</p>
          </div>
          <div class="card-footer">
            <span style="font-size:12px;color:var(--text-muted);">${c.id} · 关联 ${(c.materials_used || []).length} 种材料</span>
            <button class="btn btn-sm" data-open-combo="${esc(c.id)}">查看加工顺序与避坑</button>
          </div>
        </article>
      `;
    }).join("");
  }

  /* ---------------- Render Processes ---------------- */
  function renderProcesses() {
    const q = state.proc.q.trim().toLowerCase();
    const list = BASE_PROCESSES.filter((p) => {
      if (state.proc.cat && p.category !== state.proc.cat) return false;
      if (q) {
        const hay = `${p.id} ${p.name} ${p.en_name} ${p.category} ${p.flow} ${p.applicable_materials} ${p.limits} ${p.common_issues}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const procPhotoCount = BASE_PROCESSES.filter((x) => x.images && x.images.length).length;
    $("procSummary").innerHTML = `共收录 <strong>${list.length}</strong> 项工艺；其中 <strong>${procPhotoCount}</strong> 项已配置独立来源过程图，其余明确标记待补`;
    $("processesContainer").innerHTML = list.map((p) => {
      const hasImg = p.images && p.images.length > 0;
      return `
        <article class="mat-card">
          <div class="card-media" data-open-proc="${esc(p.id)}">
            ${hasImg ? `<img src="${esc(p.images[0].src)}" alt="${esc(p.name)}" loading="lazy" />` : renderNoPhotoBlock(p.id, p.category, p.name)}
            <div class="media-badges">
              <span class="badge badge-glass">${esc(p.category)}</span>
              <span class="badge badge-glass">工期 ${esc(p.lead_time)}</span>
              <span class="badge ${p.images && p.images.length ? "badge-verified" : "badge-pending"}">${esc(imageStatusShort(p.image_status))}</span>
            </div>
          </div>
          <div class="card-body">
            <div class="card-head" data-open-proc="${esc(p.id)}">
              <div>
                <h3 class="card-title">${esc(p.name)}</h3>
                <div class="card-en">${esc(p.en_name)}</div>
              </div>
              <span class="badge badge-neutral">成本 ${p.cost_level}/10</span>
            </div>
            <p class="card-summary"><strong>适用材料：</strong>${esc(p.applicable_materials)}</p>
            <p class="card-summary"><strong>常见问题：</strong>${esc(p.common_issues)}</p>
          </div>
          <div class="card-footer">
            <span style="font-size:12px;color:var(--text-muted);">${esc(p.id)}</span>
            <button class="btn btn-sm" data-open-proc="${esc(p.id)}">查看工艺全流程</button>
          </div>
        </article>
      `;
    }).join("");
  }

  /* ---------------- Render Cases ---------------- */
  function renderCases() {
    const q = state.kase.q.trim().toLowerCase();
    const list = BASE_CASES.filter((k) => {
      if (state.kase.theme && k.theme !== state.kase.theme) return false;
      if (q) {
        const hay = `${k.id} ${k.theme} ${k.title} ${k.materials_analysis} ${k.process_analysis} ${k.structure_analysis} ${k.cost_reduction} ${k.substitutes}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const verifiedCasePhotoCount = BASE_CASES.filter((x) => x.images && x.images.length).length;
    $("caseSummary").innerHTML = `共收录 <strong>${list.length}</strong> 个案例拆解；其中 <strong>${verifiedCasePhotoCount}</strong> 个已配置可追溯的商场案例图，其余标记为待补或方案推演`;
    $("casesContainer").innerHTML = list.map((k) => {
      const hasImg = k.images && k.images.length > 0;
      return `
        <article class="mat-card">
          <div class="card-media" data-open-case="${esc(k.id)}">
            ${hasImg ? `<img src="${esc(k.images[0].src)}" alt="${esc(k.title)}" loading="lazy" />` : renderNoPhotoBlock(k.id, k.theme, k.title)}
            <div class="media-badges">
              <span class="badge badge-glass">${esc(k.theme)}</span>
              <span class="badge badge-glass">成本 ${k.cost_level}/10</span>
              <span class="badge ${k.images && k.images.length ? "badge-verified" : "badge-pending"}">${esc(imageStatusShort(k.image_status))}</span>
            </div>
          </div>
          <div class="card-body">
            <div class="card-head" data-open-case="${esc(k.id)}">
              <h3 class="card-title">${esc(k.title)}</h3>
            </div>
            <p class="card-summary">${esc(k.materials_analysis)}</p>
            <p class="card-summary" style="color:var(--success);"><strong>降本思路：</strong>${esc(k.cost_reduction)}</p>
          </div>
          <div class="card-footer">
            <span style="font-size:12px;color:var(--text-muted);">落地难度：${esc((k.buildability || "").split("（")[0])}</span>
            <button class="btn btn-sm" data-open-case="${esc(k.id)}">拆解结构与材料</button>
          </div>
        </article>
      `;
    }).join("");
  }

  /* ---------------- Detail Modals ---------------- */
  function openMaterialDetail(id) {
    const m = findMaterialById(id);
    if (!m) return;

    // Record recent history
    userData.recent = [id].concat(userData.recent.filter((x) => x !== id)).slice(0, 12);
    saveUserData();

    const isFav = userData.favorites.includes(m.id);
    const isCmp = userData.compare.includes(m.id);
    const p = m.prices || {};

    $("modalBadges").innerHTML = `
      <span class="badge badge-info">${esc(m.id)}</span>
      <span class="badge badge-neutral">${esc(m.category)} · ${esc(m.sub_category || "")}</span>
      <span class="badge ${p.price_type === "公开报价" || p.price_type === "电商参考" ? "badge-verified" : "badge-pending"}">${esc(p.price_type || "待询价")}</span>
      <span class="badge ${m.images && m.images.length ? "badge-verified" : "badge-pending"}">${esc(m.image_status || "待补充实图")}</span>
    `;
    $("modalTitle").textContent = m.name_zh;
    $("modalSub").textContent = `${m.name_en || ""} ${m.aliases ? " · 俗称/别名：" + m.aliases : ""}`;

    $("modalHeaderActions").innerHTML = `
      <button class="btn btn-sm ${isFav ? "btn-primary" : ""}" id="mdFav">${isFav ? "已收藏" : "收藏"}</button>
      <button class="btn btn-sm ${isCmp ? "btn-primary" : ""}" id="mdCmp">${isCmp ? "已加对比" : "加入对比"}</button>
      <button class="btn btn-sm btn-primary" id="mdBudget">+ 加入预算</button>
      <button class="btn btn-sm" id="mdEdit">编辑价格/笔记</button>
      <button class="btn btn-sm" id="mdClose">关闭 ✕</button>
    `;

    const imgs = m.images || [];
    const galleryHTML = imgs.length
      ? `<div class="detail-gallery">${imgs.map((im, idx) => `
          <div class="gallery-item" data-lb-idx="${idx}">
            <img src="${esc(im.src)}" alt="${esc(im.label || m.name_zh)}" />
            <div class="gallery-cap">
              <span><strong>${esc(im.type || "图片参考")}</strong> · ${esc(im.label || "")}</span>
              <span style="display:flex;gap:10px;align-items:center;flex-shrink:0;">
                ${/^https?:\/\//i.test(im.source_url || "") ? `<a href="${esc(im.source_url)}" target="_blank" rel="noopener" onclick="event.stopPropagation()">查看来源</a>` : ""}
                <span style="color:var(--primary);">放大</span>
              </span>
            </div>
          </div>
        `).join("")}</div>`
      : `<div style="padding:18px;border:1px dashed var(--border-strong);border-radius:10px;text-align:center;margin-bottom:16px;background:var(--bg-subtle);">
           <div style="font-weight:600;color:var(--text-secondary);">该材料暂缺经核实的本地实拍图（已诚实标注「待补充实图」，绝不用错误图片或假图标填充）</div>
           <div style="font-size:12px;color:var(--text-muted);margin-top:4px;">您可以直接在下方上传工厂/打样实拍照片，将自动保存在本地浏览器并随 JSON 备份。</div>
         </div>`;

    $("modalBody").innerHTML = `
      <div class="detail-section">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;flex-wrap:wrap;gap:8px;">
          <h3 style="margin:0;">一、图片参考图库（已区分AI示意、来源待核验与公开来源图片）</h3>
          <label class="btn btn-sm" style="cursor:pointer;">
            + 上传本地实拍图
            <input type="file" id="mdUploadPhoto" accept="image/*" style="display:none;" />
          </label>
        </div>
        ${galleryHTML}
      </div>

      <div class="detail-section">
        <h3>核心落地三要素（厚度几公分 · 制作工艺 · 现场怎么固定）</h3>
        <div class="core-callout">
          <div class="core-callout-item"><strong>1. 材料大概几公分 / 厚度与规格</strong><div>${esc(m.thickness)}</div><div style="font-size:11.5px;color:var(--text-muted);margin-top:4px;">常见规格：${esc(m.specs)}</div></div>
          <div class="core-callout-item"><strong>2. 制作加工工艺</strong><div>${esc(m.process_flow)}</div><div style="font-size:11.5px;color:var(--text-muted);margin-top:4px;">表面处理：${esc(m.surface_finish)}</div></div>
          <div class="core-callout-item"><strong>3. 商场现场怎么固定</strong><div>${esc(m.mounting)}</div><div style="font-size:11.5px;color:var(--text-muted);margin-top:4px;">运输与安装：${esc(m.transport_install)}</div></div>
        </div>
      </div>

      <div class="detail-section">
        <h3>二、中国大陆市场参考价格与采购口径</h3>
        <div class="kv-grid">
          <div class="kv-box"><div class="kv-k">参考价格区间（计价单位）</div><div class="kv-v" style="font-size:16px;color:var(--primary);">${esc(formatPriceRange(p))} ${esc(p.unit || "")}</div></div>
          <div class="kv-box"><div class="kv-k">原材料批发参考价</div><div class="kv-v">${esc(p.raw_wholesale || "待询价")}</div></div>
          <div class="kv-box"><div class="kv-k">小批量采购参考价</div><div class="kv-v">${esc(p.raw_retail || "待询价")}</div></div>
          <div class="kv-box"><div class="kv-k">常规加工 / 定制成品价</div><div class="kv-v">${esc(p.processed || "待询价")}</div></div>
          <div class="kv-box"><div class="kv-k">安装人工参考价</div><div class="kv-v">${esc(p.install || "待询价")}</div></div>
          <div class="kv-box"><div class="kv-k">特殊表面工艺附加费</div><div class="kv-v">${esc(p.surface_addon || "按工艺另计")}</div></div>
          <div class="kv-box"><div class="kv-k">相对成本等级 (1-10级)</div><div class="kv-v">${renderCostDots(m.cost_index)}<div style="font-size:11.5px;color:var(--text-muted);margin-top:3px;">${esc(m.cost_basis || "")}</div></div></div>
          <div class="kv-box"><div class="kv-k">价格包含范围 / 含税说明</div><div class="kv-v" style="font-size:12px;">${esc(p.incl_process || "")}；${esc(p.incl_install || "")}；${esc(p.incl_transport || "")}；${esc(p.incl_tax || "")}</div></div>
          <div class="kv-box"><div class="kv-k">报价来源 / 查询日期 / 可信度</div><div class="kv-v" style="font-size:12px;">${esc(p.source || m.data_source || "")}（${esc(p.query_date || m.updated_at || "")} · ${esc(p.credibility || "")}）</div></div>
        </div>
      </div>

      <div class="detail-section">
        <h3>三、规格参数、加工工艺与结构安装</h3>
        <div class="kv-grid">
          <div class="kv-box"><div class="kv-k">常见规格</div><div class="kv-v">${esc(m.specs)}</div></div>
          <div class="kv-box"><div class="kv-k">常见厚度</div><div class="kv-v">${esc(m.thickness)}</div></div>
          <div class="kv-box"><div class="kv-k">材料重量 / 密度</div><div class="kv-v">${esc(m.weight)}</div></div>
          <div class="kv-box"><div class="kv-k">预计制作周期</div><div class="kv-v">${esc(m.lead_time)}</div></div>
          <div class="kv-box"><div class="kv-k">制作复杂度 / 耐久度</div><div class="kv-v">复杂度 ${m.complexity}/5 · 耐久 ${renderStars(m.durability, 5)}</div></div>
          <div class="kv-box"><div class="kv-k">国内使用频率</div><div class="kv-v">${renderStars(m.frequency, 5)} <span style="font-size:11px;color:var(--text-muted);">(${esc(m.frequency_note || "经验评级")})</span></div></div>
          <div class="kv-box" style="grid-column:1/-1;"><div class="kv-k">加工制作流程</div><div class="kv-v">${esc(m.process_flow)}</div></div>
          <div class="kv-box"><div class="kv-k">表面处理工艺</div><div class="kv-v">${esc(m.surface_finish)}</div></div>
          <div class="kv-box"><div class="kv-k">安装固定方式</div><div class="kv-v">${esc(m.mounting)}</div></div>
          <div class="kv-box"><div class="kv-k">运输及安装难度</div><div class="kv-v">${esc(m.transport_install)}</div></div>
        </div>
      </div>

      <div class="detail-section">
        <h3>四、美陈应用、搭配、优缺点与消防阻燃规范</h3>
        <div class="kv-grid">
          <div class="kv-box"><div class="kv-k">常见配套材料</div><div class="kv-v">${esc(m.paired_materials)}</div></div>
          <div class="kv-box"><div class="kv-k">推荐材料组合</div><div class="kv-v">${esc(m.recommended_combos)}</div></div>
          <div class="kv-box"><div class="kv-k">可替代材料</div><div class="kv-v">${esc(m.alternatives)}</div></div>
          <div class="kv-box"><div class="kv-k">适用场景与风格</div><div class="kv-v">${esc((m.scenarios || []).join(" / "))} · ${esc((m.styles || []).join(" / "))}</div></div>
          <div class="kv-box"><div class="kv-k">室内外适用性 / 防水 / 展示周期</div><div class="kv-v">${esc(m.indoor_outdoor)} · ${esc(m.waterproof)} · ${esc(m.display_cycle)}</div></div>
          <div class="kv-box"><div class="kv-k">材料优点</div><div class="kv-v" style="color:var(--success);">${esc(m.pros)}</div></div>
          <div class="kv-box"><div class="kv-k">材料缺点与避坑</div><div class="kv-v" style="color:var(--danger);">${esc(m.cons)}</div></div>
          <div class="kv-box" style="grid-column:1/-1;border-left:3px solid var(--warning);"><div class="kv-k">阻燃及商场消防注意事项（GB 8624-2012）</div><div class="kv-v">${esc(m.fire_rating)}</div></div>
        </div>
      </div>

      <div class="detail-section">
        <h3>五、3D 效果图材质表现与渲染引擎设置参考</h3>
        <div class="render-box"><strong>3ds Max 材质表现建议</strong>${esc(m.render_3dsmax)}</div>
        <div class="render-box"><strong>Blender 材质表现建议</strong>${esc(m.render_blender)}</div>
        <div class="render-box"><strong>Corona / V-Ray / Cycles 核心参数参考</strong>${esc(m.render_engines)}</div>
      </div>

      ${m.user_notes ? `
      <div class="detail-section">
        <h3>六、我的采购笔记 / 落地备注</h3>
        <div class="kv-box">${esc(m.user_notes)}</div>
      </div>` : ""}
    `;

    $("detailModal").classList.add("open");

    $("mdClose").onclick = closeDetailModal;
    $("mdFav").onclick = () => { toggleFavorite(m.id); openMaterialDetail(m.id); };
    $("mdCmp").onclick = () => { toggleCompare(m.id); openMaterialDetail(m.id); };
    $("mdBudget").onclick = () => { addMaterialToBudget(m.id); };
    $("mdEdit").onclick = () => { closeDetailModal(); openEditorModal(m); };

    $("mdUploadPhoto").onchange = (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      compressImageToDataURL(file, (dataUrl) => {
        if (!userData.overrides[m.id]) userData.overrides[m.id] = {};
        if (!Array.isArray(userData.overrides[m.id].extraImages)) userData.overrides[m.id].extraImages = [];
        userData.overrides[m.id].extraImages.push({
          type: "用户实拍",
          src: dataUrl,
          label: file.name,
          source_url: "本地上传实拍"
        });
        saveUserData();
        showToast("已保存本地实拍图片至该材料");
        openMaterialDetail(m.id);
        renderMaterials();
      });
    };

    $("modalBody").querySelectorAll("[data-lb-idx]").forEach((el) => {
      el.onclick = () => openLightbox(imgs, Number(el.dataset.lbIdx));
    });
  }

  function openCombinationDetail(id) {
    const c = BASE_COMBINATIONS.find((x) => x.id === id);
    if (!c) return;
    $("modalBadges").innerHTML = `<span class="badge badge-info">${esc(c.id)}</span><span class="badge badge-neutral">${esc(c.category_tag)}</span><span class="badge badge-pending">成本等级 ${c.cost_level}/10</span>`;
    $("modalTitle").textContent = c.name;
    $("modalSub").textContent = "商业美陈实战材料搭配方案";
    $("modalHeaderActions").innerHTML = `<button class="btn btn-sm" id="mdClose">关闭 ✕</button>`;

    const imgs = c.images || [];
    const linkedMats = (c.materials_used || []).map((mid) => findMaterialById(mid)).filter(Boolean);

    $("modalBody").innerHTML = `
      ${imgs.length ? `<div class="detail-gallery">${imgs.map((im, idx) => `
        <div class="gallery-item" data-lb-idx="${idx}">
          <img src="${esc(im.src)}" alt="${esc(im.label || c.name)}" />
          <div class="gallery-cap"><span>${esc(im.label || "搭配参考")}</span><span style="color:var(--primary);">放大</span></div>
        </div>`).join("")}</div>` : ""}
      <div class="detail-section">
        <h3>关联核心材料（点击查看单品参数）</h3>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          ${linkedMats.length ? linkedMats.map((m) => `<button class="btn btn-sm" data-jump-mat="${esc(m.id)}">${esc(m.id)} · ${esc(m.name_zh)}</button>`).join("") : '<span style="color:var(--text-muted);">通用结构组合</span>'}
        </div>
      </div>
      <div class="detail-section">
        <h3>搭配落地工艺与施工要点</h3>
        <div class="kv-grid">
          <div class="kv-box" style="grid-column:1/-1;"><div class="kv-k">标准加工顺序</div><div class="kv-v">${esc(c.process_sequence)}</div></div>
          <div class="kv-box"><div class="kv-k">适用场景</div><div class="kv-v">${esc(c.scenarios)}</div></div>
          <div class="kv-box"><div class="kv-k">视觉效果</div><div class="kv-v">${esc(c.visual_effect)}</div></div>
          <div class="kv-box" style="grid-column:1/-1;border-left:3px solid var(--warning);"><div class="kv-k">施工注意事项与避坑</div><div class="kv-v">${esc(c.construction_notes)}</div></div>
        </div>
      </div>
    `;
    $("detailModal").classList.add("open");
    $("mdClose").onclick = closeDetailModal;
    $("modalBody").querySelectorAll("[data-jump-mat]").forEach((b) => {
      b.onclick = () => openMaterialDetail(b.dataset.jumpMat);
    });
    $("modalBody").querySelectorAll("[data-lb-idx]").forEach((el) => {
      el.onclick = () => openLightbox(imgs, Number(el.dataset.lbIdx));
    });
  }

  function openProcessDetail(id) {
    const p = BASE_PROCESSES.find((x) => x.id === id);
    if (!p) return;
    $("modalBadges").innerHTML = `<span class="badge badge-info">${esc(p.id)}</span><span class="badge badge-neutral">${esc(p.category)}</span><span class="badge badge-pending">成本 ${p.cost_level}/10</span>`;
    $("modalTitle").textContent = `${p.name} (${p.en_name})`;
    $("modalSub").textContent = `预计加工周期：${p.lead_time}`;
    $("modalHeaderActions").innerHTML = `<button class="btn btn-sm" id="mdClose">关闭 ✕</button>`;

    const imgs = p.images || [];
    $("modalBody").innerHTML = `
      ${imgs.length ? `<div class="detail-gallery">${imgs.map((im, idx) => `
        <div class="gallery-item" data-lb-idx="${idx}">
          <img src="${esc(im.src)}" alt="${esc(im.label || p.name)}" />
          <div class="gallery-cap"><span>${esc(im.type || "工艺参考图")} · ${esc(im.label || "")}</span><span style="display:flex;gap:10px;align-items:center;">${/^https?:\/\//i.test(im.source_url || "") ? `<a href="${esc(im.source_url)}" target="_blank" rel="noopener" onclick="event.stopPropagation()">查看来源</a>` : ""}<span style="color:var(--primary);">放大</span></span></div>
        </div>`).join("")}</div>` : `<div class="img-load-fallback">该工艺暂缺对应加工过程图；不使用材料图冒充工艺实拍。</div>`}
      <div class="kv-grid">
        <div class="kv-box" style="grid-column:1/-1;"><div class="kv-k">标准加工流程</div><div class="kv-v">${esc(p.flow)}</div></div>
        <div class="kv-box" style="grid-column:1/-1;"><div class="kv-k">适用材料范围</div><div class="kv-v">${esc(p.applicable_materials)}</div></div>
        <div class="kv-box"><div class="kv-k">加工限制与边界</div><div class="kv-v">${esc(p.limits)}</div></div>
        <div class="kv-box"><div class="kv-k">常见品控问题</div><div class="kv-v" style="color:var(--danger);">${esc(p.common_issues)}</div></div>
      </div>
    `;
    $("detailModal").classList.add("open");
    $("mdClose").onclick = closeDetailModal;
    $("modalBody").querySelectorAll("[data-lb-idx]").forEach((el) => {
      el.onclick = () => openLightbox(imgs, Number(el.dataset.lbIdx));
    });
  }

  function openCaseDetail(id) {
    const k = BASE_CASES.find((x) => x.id === id);
    if (!k) return;
    $("modalBadges").innerHTML = `<span class="badge badge-info">${esc(k.id)}</span><span class="badge badge-neutral">${esc(k.theme)}</span><span class="badge badge-pending">成本等级 ${k.cost_level}/10</span>`;
    $("modalTitle").textContent = k.title;
    $("modalSub").textContent = k.reference_note || "";
    $("modalHeaderActions").innerHTML = `<button class="btn btn-sm" id="mdClose">关闭 ✕</button>`;

    const imgs = k.images || [];
    $("modalBody").innerHTML = `
      ${imgs.length ? `<div class="detail-gallery">${imgs.map((im, idx) => `
        <div class="gallery-item" data-lb-idx="${idx}">
          <img src="${esc(im.src)}" alt="${esc(im.label || k.title)}" />
          <div class="gallery-cap"><span>${esc(im.type || "案例参考图")} · ${esc(im.label || "")}</span><span style="display:flex;gap:10px;align-items:center;">${/^https?:\/\//i.test(im.source_url || "") ? `<a href="${esc(im.source_url)}" target="_blank" rel="noopener" onclick="event.stopPropagation()">查看来源</a>` : ""}<span style="color:var(--primary);">放大</span></span></div>
        </div>`).join("")}</div>` : `<div class="img-load-fallback">该主题尚未匹配到可核验的商场落地图片；当前内容为方案拆解参考。</div>`}
      <div class="kv-grid">
        <div class="kv-box" style="grid-column:1/-1;"><div class="kv-k">使用材料拆解</div><div class="kv-v">${esc(k.materials_analysis)}</div></div>
        <div class="kv-box" style="grid-column:1/-1;"><div class="kv-k">采用工艺拆解</div><div class="kv-v">${esc(k.process_analysis)}</div></div>
        <div class="kv-box" style="grid-column:1/-1;"><div class="kv-k">内部隐藏结构分析</div><div class="kv-v">${esc(k.structure_analysis)}</div></div>
        <div class="kv-box"><div class="kv-k">材料搭配逻辑</div><div class="kv-v">${esc(k.combination_logic)}</div></div>
        <div class="kv-box"><div class="kv-k">落地制作难易度</div><div class="kv-v">${esc(k.buildability)}</div></div>
        <div class="kv-box" style="grid-column:1/-1;border-left:3px solid var(--success);"><div class="kv-k">低成本优化建议</div><div class="kv-v">${esc(k.cost_reduction)}</div></div>
        <div class="kv-box" style="grid-column:1/-1;"><div class="kv-k">可替换材料方案</div><div class="kv-v">${esc(k.substitutes)}</div></div>
      </div>
      <div style="margin-top:14px;padding:10px 12px;border-radius:8px;background:var(--warning-soft);color:var(--warning);font-size:12px;">
        ${esc(k.inference_disclaimer)}
      </div>
    `;
    $("detailModal").classList.add("open");
    $("mdClose").onclick = closeDetailModal;
    $("modalBody").querySelectorAll("[data-lb-idx]").forEach((el) => {
      el.onclick = () => openLightbox(imgs, Number(el.dataset.lbIdx));
    });
  }

  function closeDetailModal() {
    $("detailModal").classList.remove("open");
  }

  /* ---------------- Lightbox ---------------- */
  function openLightbox(images, idx) {
    if (!images || !images.length) return;
    state.lightbox.images = images;
    state.lightbox.idx = Math.max(0, Math.min(images.length - 1, idx || 0));
    renderLightbox();
    $("lightbox").classList.add("open");
  }

  function renderLightbox() {
    const im = state.lightbox.images[state.lightbox.idx];
    if (!im) return;
    $("lbImg").src = im.src;
    $("lbTitle").textContent = `${im.type ? "[" + im.type + "] " : ""}${im.label || ""} (${state.lightbox.idx + 1}/${state.lightbox.images.length})`;
    const srcUrl = im.source_url || "";
    if (srcUrl.startsWith("http")) {
      $("lbSource").innerHTML = `图片来源：<a href="${esc(srcUrl)}" target="_blank" rel="noopener noreferrer" style="color:#93c5fd;">${esc(srcUrl)}</a>`;
    } else {
      $("lbSource").textContent = srcUrl ? `图片来源：${srcUrl}` : "";
    }
  }

  /* ---------------- Favorites & Compare ---------------- */
  function toggleFavorite(id) {
    if (userData.favorites.includes(id)) {
      userData.favorites = userData.favorites.filter((x) => x !== id);
      showToast("已取消收藏");
    } else {
      userData.favorites.unshift(id);
      showToast("已加入我的收藏");
    }
    saveUserData();
    if (state.tab === "materials") renderMaterials();
    if (state.tab === "workspace") renderWorkspace();
  }

  function toggleCompare(id) {
    if (userData.compare.includes(id)) {
      userData.compare = userData.compare.filter((x) => x !== id);
      showToast("已移出对比列表");
    } else {
      if (userData.compare.length >= 4) {
        showToast("横向对比最多支持 4 种材料，请先移除 1 项。");
        return;
      }
      userData.compare.push(id);
      showToast(`已加入横向对比（${userData.compare.length}/4）`);
    }
    saveUserData();
    if (state.tab === "materials") renderMaterials();
    if (state.tab === "workspace") renderWorkspace();
  }

  function renderWorkspace() {
    const cmpMats = userData.compare.map(findMaterialById).filter(Boolean);
    if (!cmpMats.length) {
      $("compareContainer").innerHTML = `<div style="color:var(--text-muted);font-size:13px;padding:10px 0;">暂未选择对比材料。请在「材料库」卡片中点击「对比」按钮（最多选 4 项）。</div>`;
    } else {
      const rows = [
        ["分类 / 质感", (m) => `${m.category} · ${m.texture || "-"}`],
        ["参考价格", (m) => `${formatPriceRange(m.prices)} ${(m.prices && m.prices.unit) || ""}`],
        ["报价来源类型", (m) => (m.prices && m.prices.price_type) || "待询价"],
        ["相对成本等级", (m) => `${m.cost_index}/10`],
        ["使用频率(经验)", (m) => renderStars(m.frequency, 5)],
        ["制作复杂度 / 工期", (m) => `${m.complexity}/5 · ${m.lead_time}`],
        ["室内外 / 防水", (m) => `${m.indoor_outdoor} · ${m.waterproof}`],
        ["常见规格与厚度", (m) => `${m.specs} / ${m.thickness}`],
        ["核心优点", (m) => m.pros],
        ["主要缺点", (m) => m.cons],
        ["阻燃与消防注意", (m) => m.fire_rating],
        ["推荐替代材料", (m) => m.alternatives]
      ];
      $("compareContainer").innerHTML = `
        <div class="table-wrap">
          <table class="data-table compare-table">
            <thead>
              <tr>
                <th>对比维度</th>
                ${cmpMats.map((m) => `<th>${esc(m.name_zh)} <button class="icon-action" style="margin-left:6px;" data-cmp="${esc(m.id)}">移除</button></th>`).join("")}
              </tr>
            </thead>
            <tbody>
              ${rows.map(([label, fn]) => `
                <tr>
                  <td>${esc(label)}</td>
                  ${cmpMats.map((m) => `<td>${esc(fn(m))}</td>`).join("")}
                </tr>
              `).join("")}
            </tbody>
          </table>
        </div>
      `;
    }

    const favMats = userData.favorites.map(findMaterialById).filter(Boolean);
    $("favCountText").textContent = `共收藏 ${favMats.length} 种材料`;
    $("favContainer").innerHTML = favMats.length
      ? favMats.map(buildMaterialCardHTML).join("")
      : `<div style="color:var(--text-muted);font-size:13px;">还没有收藏的材料。</div>`;

    const recMats = userData.recent.map(findMaterialById).filter(Boolean);
    $("recentContainer").innerHTML = recMats.length
      ? recMats.map(buildMaterialCardHTML).join("")
      : `<div style="color:var(--text-muted);font-size:13px;">暂无浏览记录。</div>`;
  }

  /* ---------------- Budget Calculator ---------------- */
  function addMaterialToBudget(matId) {
    const m = findMaterialById(matId);
    if (!m) return;
    const p = m.prices || {};
    const midPrice = p.price_min !== null && p.price_min !== undefined
      ? Math.round((Number(p.price_min) + Number(p.price_max || p.price_min)) / 2)
      : 0;
    userData.budget.items.push({
      uid: "B" + Date.now() + Math.floor(Math.random() * 100),
      matId: m.id,
      name: m.name_zh,
      spec: m.specs || "常规规格",
      unit: p.unit || "元/㎡",
      qty: 10,
      waste: 8,
      unitPrice: midPrice,
      processFee: 0,
      laborFee: 0
    });
    saveUserData();
    showToast(`已将「${m.name_zh}」加入预算计算器`);
    if (state.tab === "budget") renderBudget();
  }

  function renderBudget() {
    const b = userData.budget;
    $("projName").value = b.projectName || "";
    $("projClient").value = b.client || "";
    $("projDate").value = b.date || new Date().toISOString().slice(0, 10);
    $("feeInstall").value = b.install || 0;
    $("feeTransport").value = b.transport || 0;
    $("feeDismantle").value = b.dismantle || 0;
    $("rateMgmt").value = b.mgmtRate ?? 8;
    $("rateTax").value = b.taxRate ?? 6;
    $("rateProfit").value = b.profitRate ?? 20;

    const tbody = $("budgetTbody");
    if (!b.items.length) {
      tbody.innerHTML = `<tr><td colspan="9" style="text-align:center;padding:28px;color:var(--text-muted);">预算清单为空。请从「材料库」点击「+预算」或点击上方「+ 手动添加明细行」。</td></tr>`;
    } else {
      tbody.innerHTML = b.items.map((it, idx) => {
        const sub = calcRowSubtotal(it);
        return `
          <tr data-bidx="${idx}">
            <td><input type="text" class="input" data-bfield="name" value="${esc(it.name)}" style="min-width:150px;" /></td>
            <td><input type="text" class="input" data-bfield="spec" value="${esc(it.spec)}" style="min-width:120px;" /></td>
            <td><input type="number" class="num-input" data-bfield="qty" value="${it.qty}" min="0" step="0.5" /></td>
            <td><input type="number" class="num-input" data-bfield="waste" value="${it.waste}" min="0" max="100" step="1" style="width:64px;" /></td>
            <td><input type="number" class="num-input" data-bfield="unitPrice" value="${it.unitPrice}" min="0" /></td>
            <td><input type="number" class="num-input" data-bfield="processFee" value="${it.processFee}" min="0" /></td>
            <td><input type="number" class="num-input" data-bfield="laborFee" value="${it.laborFee}" min="0" /></td>
            <td style="font-weight:700;white-space:nowrap;">¥${Math.round(sub).toLocaleString()}</td>
            <td class="no-print"><button class="btn btn-danger btn-sm" data-bdel="${idx}">删</button></td>
          </tr>
        `;
      }).join("");
    }
    recalcBudgetSummary();
  }

  function calcRowSubtotal(it) {
    const qty = Number(it.qty) || 0;
    const waste = Number(it.waste) || 0;
    const unitPrice = Number(it.unitPrice) || 0;
    const proc = Number(it.processFee) || 0;
    const labor = Number(it.laborFee) || 0;
    return qty * (1 + waste / 100) * unitPrice + proc + labor;
  }

  function recalcBudgetSummary() {
    const b = userData.budget;
    const direct = b.items.reduce((acc, it) => acc + calcRowSubtotal(it), 0);
    const install = Number(b.install) || 0;
    const transport = Number(b.transport) || 0;
    const dismantle = Number(b.dismantle) || 0;
    const base = direct + install + transport + dismantle;
    const mgmt = base * ((Number(b.mgmtRate) || 0) / 100);
    const totalCost = base + mgmt;
    const lowRange = Math.round(totalCost * 0.88);
    const highRange = Math.round(totalCost * 1.12);
    const profit = totalCost * ((Number(b.profitRate) || 0) / 100);
    const preTax = totalCost + profit;
    const tax = preTax * ((Number(b.taxRate) || 0) / 100);
    const finalQuote = preTax + tax;

    $("sumDirect").textContent = "¥" + Math.round(direct).toLocaleString();
    $("sumMgmt").textContent = "¥" + Math.round(mgmt).toLocaleString();
    $("sumCost").textContent = "¥" + Math.round(totalCost).toLocaleString();
    $("sumRange").textContent = `¥${lowRange.toLocaleString()} - ¥${highRange.toLocaleString()}`;
    $("sumProfit").textContent = "¥" + Math.round(profit).toLocaleString();
    $("sumTax").textContent = "¥" + Math.round(tax).toLocaleString();
    $("sumQuote").textContent = "¥" + Math.round(finalQuote).toLocaleString();
  }

  function exportBudgetCSV() {
    const b = userData.budget;
    const lines = [
      ["项目名称", b.projectName || "", "甲方/商场", b.client || "", "日期", b.date || ""],
      [],
      ["序号", "材料/项目名称", "规格与单位", "数量", "损耗率(%)", "材料单价(元)", "加工费(元)", "人工费(元)", "小计(元)"]
    ];
    b.items.forEach((it, i) => {
      lines.push([i + 1, it.name, `${it.spec} (${it.unit || ""})`, it.qty, it.waste, it.unitPrice, it.processFee, it.laborFee, Math.round(calcRowSubtotal(it))]);
    });
    lines.push([]);
    lines.push(["现场安装费(元)", b.install, "运输费(元)", b.transport, "撤场拆除费(元)", b.dismantle]);
    lines.push(["管理费率(%)", b.mgmtRate, "预期利润率(%)", b.profitRate, "税费率(%)", b.taxRate]);
    lines.push(["项目总成本", $("sumCost").textContent, "建议对外含税报价", $("sumQuote").textContent]);

    const csv = "\uFEFF" + lines.map((r) => r.map((c) => `"${String(c ?? "").replace(/"/g, '""')}"`).join(",")).join("\n");
    downloadFile(csv, `${b.projectName || "美陈预算报价单"}.csv`, "text/csv;charset=utf-8");
    showToast("已导出 Excel 兼容 CSV 报价单");
  }

  /* ---------------- Add / Edit Material Modal ---------------- */
  let pendingEditorPhotos = [];

  function openEditorModal(mat) {
    pendingEditorPhotos = [];
    $("edPhotoInput").value = "";
    if (mat) {
      $("editorTitle").textContent = `编辑材料价格与笔记 · ${mat.id}`;
      $("edId").value = mat.id;
      $("edNameZh").value = mat.name_zh || "";
      $("edNameEn").value = mat.name_en || "";
      $("edAliases").value = mat.aliases || "";
      $("edCategory").value = mat.category || CATEGORIES[0];
      $("edSpecs").value = mat.specs || "";
      $("edThickness").value = mat.thickness || "";
      $("edUnit").value = (mat.prices && mat.prices.unit) || "元/㎡";
      $("edPriceMin").value = mat.prices && mat.prices.price_min !== null ? mat.prices.price_min : "";
      $("edPriceMax").value = mat.prices && mat.prices.price_max !== null ? mat.prices.price_max : "";
      $("edProcessed").value = (mat.prices && mat.prices.processed) || "";
      $("edCostIndex").value = mat.cost_index || 5;
      $("edIndoor").value = mat.indoor_outdoor || "室内为主";
      $("edLeadTime").value = mat.lead_time || "3-7天";
      $("edSource").value = (mat.prices && mat.prices.source) || "";
      $("edProcess").value = mat.process_flow || "";
      $("edNotes").value = mat.user_notes || "";
    } else {
      $("editorTitle").textContent = "新增自定义材料";
      $("materialForm").reset();
      $("edId").value = "";
      $("edCostIndex").value = 5;
      $("edIndoor").value = "室内为主";
      $("edLeadTime").value = "3-7天";
    }
    $("editorModal").classList.add("open");
  }

  function compressImageToDataURL(file, cb) {
    const reader = new FileReader();
    reader.onload = (ev) => {
      const img = new Image();
      img.onload = () => {
        const maxW = 800;
        const scale = img.width > maxW ? maxW / img.width : 1;
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        let url = canvas.toDataURL("image/webp", 0.8);
        if (!url.startsWith("data:image/webp")) url = canvas.toDataURL("image/jpeg", 0.8);
        cb(url);
      };
      img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
  }

  /* ---------------- Backup / Restore ---------------- */
  function downloadFile(content, filename, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { a.remove(); URL.revokeObjectURL(url); }, 100);
  }

  /* ---------------- Event Binding ---------------- */
  function bindEvents() {
    document.addEventListener("error", (e) => {
      const img = e.target;
      if (!img || img.tagName !== "IMG" || img.dataset.failureHandled === "1") return;
      img.dataset.failureHandled = "1";
      img.style.display = "none";
      const host = img.closest(".card-media, .gallery-item");
      if (host && !host.querySelector(".img-load-fallback")) {
        const ph = document.createElement("div");
        ph.className = "img-load-fallback";
        ph.textContent = "图片源站暂不可用；可通过来源链接打开原页面";
        host.insertBefore(ph, host.firstChild);
      }
    }, true);
    $("brandHome").onclick = () => switchTab("materials");

    $("mainNav").addEventListener("click", (e) => {
      const btn = e.target.closest(".nav-tab");
      if (btn && btn.dataset.tab) switchTab(btn.dataset.tab);
    });

    $("btnTheme").onclick = () => {
      userData.theme = userData.theme === "dark" ? "light" : "dark";
      applyTheme();
      saveUserData();
    };

    $("btnAddMaterial").onclick = () => openEditorModal(null);
    $("btnCloseEditor").onclick = () => $("editorModal").classList.remove("open");
    $("btnCancelEditor").onclick = () => $("editorModal").classList.remove("open");

    $("edPhotoInput").onchange = (e) => {
      pendingEditorPhotos = [];
      const files = Array.from(e.target.files || []).slice(0, 5);
      files.forEach((f) => {
        compressImageToDataURL(f, (url) => {
          pendingEditorPhotos.push({ type: "用户实拍", src: url, label: f.name, source_url: "本地上传实拍" });
        });
      });
    };

    $("materialForm").onsubmit = (e) => {
      e.preventDefault();
      const existingId = $("edId").value.trim();
      const pMin = $("edPriceMin").value !== "" ? Number($("edPriceMin").value) : null;
      const pMax = $("edPriceMax").value !== "" ? Number($("edPriceMax").value) : pMin;

      if (existingId && BASE_MATERIALS.some((m) => m.id === existingId)) {
        const ov = userData.overrides[existingId] || {};
        ov.price_min = pMin;
        ov.price_max = pMax;
        ov.processed = $("edProcessed").value.trim();
        ov.source = $("edSource").value.trim();
        ov.notes = $("edNotes").value.trim();
        if (pendingEditorPhotos.length) {
          ov.extraImages = (ov.extraImages || []).concat(pendingEditorPhotos);
        }
        userData.overrides[existingId] = ov;
        showToast("已更新该材料的本地价格与笔记");
      } else {
        const newId = existingId || "U" + String(userData.customMaterials.length + 1).padStart(3, "0");
        const entry = {
          id: newId,
          name_zh: $("edNameZh").value.trim(),
          name_en: $("edNameEn").value.trim(),
          aliases: $("edAliases").value.trim(),
          category: $("edCategory").value,
          sub_category: "用户自定义",
          images: pendingEditorPhotos.slice(),
          image_status: pendingEditorPhotos.length ? "已配实图" : "待补充实图",
          specs: $("edSpecs").value.trim() || "按需定制",
          thickness: $("edThickness").value.trim() || "常规",
          weight: "待核实",
          prices: {
            unit: $("edUnit").value,
            raw_wholesale: "待询价",
            raw_retail: "待询价",
            processed: $("edProcessed").value.trim() || "待询价",
            install: "另计",
            surface_addon: "另计",
            price_min: pMin,
            price_max: pMax,
            price_type: pMin !== null ? "自定义报价" : "待询价",
            source: $("edSource").value.trim() || "用户自定义录入",
            query_date: new Date().toISOString().slice(0, 10),
            credibility: "自有记录"
          },
          process_flow: $("edProcess").value.trim() || "按供应商工艺标准",
          surface_finish: "自定义",
          mounting: "按现场结构固定",
          paired_materials: "-",
          recommended_combos: "-",
          alternatives: "-",
          pros: $("edNotes").value.trim() || "用户自定义新增材料",
          cons: "-",
          styles: ["自定义"],
          scenarios: ["商业美陈通用"],
          indoor_outdoor: $("edIndoor").value.trim() || "室内为主",
          waterproof: "按规格确认",
          durability: 4,
          fire_rating: "室内购物中心进场请按 GB 8624-2012 B1 级核验。",
          frequency: 3,
          frequency_note: "自定义评级",
          cost_index: Number($("edCostIndex").value) || 5,
          cost_basis: "用户自定义成本等级",
          complexity: 3,
          lead_time: $("edLeadTime").value.trim() || "3-7天",
          transport_install: "常规",
          display_cycle: "中期1-3个月",
          texture: "自定义",
          is_luminous: false,
          is_transparent: false,
          is_soft: false,
          render_3dsmax: "按实物光泽度与贴图设置 VRayMtl / CoronaPhysicalMtl。",
          render_blender: "Principled BSDF 按实物 Roughness 调节。",
          render_engines: "按打样实物校准。",
          user_notes: $("edNotes").value.trim(),
          data_source: "用户自定义录入",
          updated_at: new Date().toISOString().slice(0, 10)
        };
        const idx = userData.customMaterials.findIndex((x) => x.id === newId);
        if (idx >= 0) userData.customMaterials[idx] = entry;
        else userData.customMaterials.unshift(entry);
        showToast(`已保存自定义材料「${entry.name_zh}」`);
      }

      saveUserData();
      $("editorModal").classList.remove("open");
      populateFilterOptions();
      renderMaterials();
    };

    // Backup modal
    $("btnBackup").onclick = () => $("backupModal").classList.add("open");
    $("btnCloseBackup").onclick = () => $("backupModal").classList.remove("open");
    $("btnExportUserJSON").onclick = () => {
      downloadFile(JSON.stringify(userData, null, 2), `商场美陈数据库_个人备份_${new Date().toISOString().slice(0, 10)}.json`, "application/json");
      showToast("已导出个人备份 JSON");
    };
    $("btnExportFullJSON").onclick = () => {
      const full = { exported_at: new Date().toISOString(), materials: getAllMaterials(), combinations: BASE_COMBINATIONS, processes: BASE_PROCESSES, cases: BASE_CASES };
      downloadFile(JSON.stringify(full, null, 2), `商场美陈材料全库_${new Date().toISOString().slice(0, 10)}.json`, "application/json");
      showToast("已导出完整全库 JSON");
    };
    $("importJsonFile").onchange = (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = (ev) => {
        try {
          const parsed = JSON.parse(ev.target.result);
          if (parsed && typeof parsed === "object") {
            userData = Object.assign({}, userData, parsed);
            saveUserData();
            applyTheme();
            populateFilterOptions();
            renderMaterials();
            $("backupModal").classList.remove("open");
            showToast("备份数据已成功恢复");
          }
        } catch (err) {
          showToast("JSON 文件格式无效，无法导入");
        }
      };
      reader.readAsText(file);
    };

    // Category bar click
    $("categoryBar").addEventListener("click", (e) => {
      const btn = e.target.closest(".cat-pill");
      if (!btn) return;
      state.mat.category = btn.dataset.cat;
      state.page = 1;
      renderMaterials();
    });

    // Materials search & filters
    const bindInput = (id, key) => {
      $(id).addEventListener("input", (e) => {
        state.mat[key] = e.target.value;
        state.page = 1;
        renderMaterials();
      });
    };
    const bindSelect = (id, key) => {
      $(id).addEventListener("change", (e) => {
        state.mat[key] = e.target.value;
        state.page = 1;
        renderMaterials();
      });
    };

    bindInput("matSearch", "q");
    bindInput("fPriceMin", "priceMin");
    bindInput("fPriceMax", "priceMax");
    bindSelect("matSort", "sort");
    bindSelect("fIndoor", "indoor");
    bindSelect("fTexture", "texture");
    bindSelect("fProcess", "process");
    bindSelect("fScenario", "scenario");
    bindSelect("fUnit", "unit");
    bindSelect("fPriceType", "priceType");
    bindSelect("fCost", "cost");
    bindSelect("fFreq", "freq");
    bindSelect("fComplexity", "complexity");
    bindSelect("fLeadTime", "leadTime");
    bindSelect("fCycle", "cycle");
    bindSelect("fImageStatus", "imageStatus");

    const bindChip = (id, key) => {
      $(id).onclick = () => {
        state.mat[key] = !state.mat[key];
        $(id).classList.toggle("active", state.mat[key]);
        state.page = 1;
        renderMaterials();
      };
    };
    bindChip("togLuminous", "luminous");
    bindChip("togTransparent", "transparent");
    bindChip("togSoft", "soft");
    bindChip("togHasImg", "hasImg");

    $("btnToggleFilters").onclick = () => {
      state.filtersOpen = !state.filtersOpen;
      $("filterGrid").classList.toggle("collapsed", !state.filtersOpen);
      $("btnToggleFilters").textContent = state.filtersOpen ? "高级筛选 ▾" : "高级筛选 ▸";
    };

    $("btnResetFilters").onclick = () => {
      state.mat = {
        q: "", category: "", indoor: "", texture: "", process: "", scenario: "",
        unit: "", priceType: "", priceMin: "", priceMax: "", cost: "", freq: "",
        complexity: "", leadTime: "", cycle: "", imageStatus: "",
        luminous: false, transparent: false, soft: false, hasImg: true, sort: "default"
      };
      state.page = 1;
      ["matSearch", "fIndoor", "fTexture", "fProcess", "fScenario", "fUnit", "fPriceType", "fPriceMin", "fPriceMax", "fCost", "fFreq", "fComplexity", "fLeadTime", "fCycle", "fImageStatus"].forEach((id) => { $(id).value = ""; });
      $("matSort").value = "default";
      ["togLuminous", "togTransparent", "togSoft"].forEach((id) => $(id).classList.remove("active"));
      $("togHasImg").classList.add("active");
      renderMaterials();
    };

    document.querySelectorAll(".view-btn").forEach((b) => {
      b.onclick = () => {
        state.viewMode = b.dataset.view;
        document.querySelectorAll(".view-btn").forEach((x) => x.classList.toggle("active", x === b));
        renderMaterials();
      };
    });

    $("pageSizeSelect").onchange = (e) => {
      state.pageSize = Number(e.target.value) || 48;
      state.page = 1;
      renderMaterials();
    };

    $("materialsPagination").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-page]");
      if (!btn || btn.disabled) return;
      state.page = Number(btn.dataset.page);
      renderMaterials();
      window.scrollTo({ top: 0, behavior: "smooth" });
    });

    // Global delegated clicks for cards/tables across all tabs
    document.body.addEventListener("click", (e) => {
      const openMat = e.target.closest("[data-open-mat]");
      if (openMat) { openMaterialDetail(openMat.dataset.openMat); return; }
      const favBtn = e.target.closest("[data-fav]");
      if (favBtn) { toggleFavorite(favBtn.dataset.fav); return; }
      const cmpBtn = e.target.closest("[data-cmp]");
      if (cmpBtn) { toggleCompare(cmpBtn.dataset.cmp); return; }
      const budBtn = e.target.closest("[data-add-budget]");
      if (budBtn) { addMaterialToBudget(budBtn.dataset.addBudget); return; }

      const openCombo = e.target.closest("[data-open-combo]");
      if (openCombo) { openCombinationDetail(openCombo.dataset.openCombo); return; }
      const openProc = e.target.closest("[data-open-proc]");
      if (openProc) { openProcessDetail(openProc.dataset.openProc); return; }
      const openCase = e.target.closest("[data-open-case]");
      if (openCase) { openCaseDetail(openCase.dataset.openCase); return; }
    });

    // Combinations / Processes / Cases filters
    $("comboSearch").oninput = (e) => { state.combo.q = e.target.value; renderCombinations(); };
    $("comboCat").onchange = (e) => { state.combo.cat = e.target.value; renderCombinations(); };
    $("comboCost").onchange = (e) => { state.combo.cost = e.target.value; renderCombinations(); };

    $("procSearch").oninput = (e) => { state.proc.q = e.target.value; renderProcesses(); };
    $("procCat").onchange = (e) => { state.proc.cat = e.target.value; renderProcesses(); };

    $("caseSearch").oninput = (e) => { state.kase.q = e.target.value; renderCases(); };
    $("caseTheme").onchange = (e) => { state.kase.theme = e.target.value; renderCases(); };

    // Budget events
    $("btnAddCustomBudget").onclick = () => {
      userData.budget.items.push({
        uid: "B" + Date.now(),
        matId: "",
        name: "自定义美陈项目",
        spec: "按图定制",
        unit: "元/项",
        qty: 1,
        waste: 0,
        unitPrice: 1000,
        processFee: 0,
        laborFee: 0
      });
      saveUserData();
      renderBudget();
    };
    $("btnExportCSV").onclick = exportBudgetCSV;
    $("btnPrintBudget").onclick = () => window.print();
    $("btnClearBudget").onclick = () => {
      userData.budget.items = [];
      saveUserData();
      renderBudget();
      showToast("已清空预算明细");
    };

    $("budgetTbody").addEventListener("input", (e) => {
      const tr = e.target.closest("tr[data-bidx]");
      if (!tr) return;
      const idx = Number(tr.dataset.bidx);
      const field = e.target.dataset.bfield;
      if (!field || !userData.budget.items[idx]) return;
      userData.budget.items[idx][field] = e.target.type === "number" ? Number(e.target.value) : e.target.value;
      tr.children[7].textContent = "¥" + Math.round(calcRowSubtotal(userData.budget.items[idx])).toLocaleString();
      recalcBudgetSummary();
      saveUserData();
    });

    $("budgetTbody").addEventListener("click", (e) => {
      const del = e.target.closest("[data-bdel]");
      if (!del) return;
      userData.budget.items.splice(Number(del.dataset.bdel), 1);
      saveUserData();
      renderBudget();
    });

    [
      ["projName", "projectName", "str"],
      ["projClient", "client", "str"],
      ["projDate", "date", "str"],
      ["feeInstall", "install", "num"],
      ["feeTransport", "transport", "num"],
      ["feeDismantle", "dismantle", "num"],
      ["rateMgmt", "mgmtRate", "num"],
      ["rateTax", "taxRate", "num"],
      ["rateProfit", "profitRate", "num"]
    ].forEach(([id, key, type]) => {
      $(id).addEventListener("input", (e) => {
        userData.budget[key] = type === "num" ? Number(e.target.value) : e.target.value;
        recalcBudgetSummary();
        saveUserData();
      });
    });

    // Workspace clear buttons
    $("btnClearCompare").onclick = () => { userData.compare = []; saveUserData(); renderWorkspace(); };
    $("btnClearRecent").onclick = () => { userData.recent = []; saveUserData(); renderWorkspace(); };

    // Modal backdrop & Lightbox controls
    ["detailModal", "editorModal", "backupModal"].forEach((id) => {
      $(id).addEventListener("click", (e) => {
        if (e.target === $(id)) $(id).classList.remove("open");
      });
    });

    $("lbClose").onclick = () => $("lightbox").classList.remove("open");
    $("lbPrev").onclick = () => {
      const len = state.lightbox.images.length;
      if (!len) return;
      state.lightbox.idx = (state.lightbox.idx - 1 + len) % len;
      renderLightbox();
    };
    $("lbNext").onclick = () => {
      const len = state.lightbox.images.length;
      if (!len) return;
      state.lightbox.idx = (state.lightbox.idx + 1) % len;
      renderLightbox();
    };
    $("lightbox").addEventListener("click", (e) => {
      if (e.target === $("lightbox")) $("lightbox").classList.remove("open");
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        $("lightbox").classList.remove("open");
        $("detailModal").classList.remove("open");
        $("editorModal").classList.remove("open");
        $("backupModal").classList.remove("open");
      } else if ($("lightbox").classList.contains("open")) {
        if (e.key === "ArrowLeft") $("lbPrev").click();
        if (e.key === "ArrowRight") $("lbNext").click();
      }
    });
  }

  /* ---------------- Init ---------------- */
  applyTheme();
  populateFilterOptions();
  updateNavBadges();
  bindEvents();
  renderMaterials();
})();
