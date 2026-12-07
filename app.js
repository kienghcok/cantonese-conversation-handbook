(function () {
  const data = window.HANDBOOK_DATA;
  if (!data || !Array.isArray(data.chapters) || !data.chapters.length) return;

  // ==================== 靜態配置與對照表 ====================
  const STORAGE_KEY = "jyut_handbook_prefs_v1";
  const PARTS = [
    { key: "上編", label: "上編 · 情景會話（001–200）" },
    { key: "下編", label: "下編 · 功能應對（001–200）" }
  ];
  const MASK_MODES = [
    { key: "none", label: "正常", toast: "已顯示全部拼音與對譯" },
    { key: "mandarin", label: "遮譯文", toast: "背誦模式：已隱藏普通話對譯（點擊單句可臨時查看）" },
    { key: "pinyin", label: "遮拼音", toast: "聽讀模式：已隱藏注音（點擊單句可臨時查看）" }
  ];

  // 廣州話拼音（1960版）→ 香港粵拼（LSHK Jyutping）映射表
  const SUP_TONE_MAP = { "¹": "1", "²": "2", "³": "3", "⁴": "4", "⁵": "5", "⁶": "6", "⁻": "-" };
  const JQX_INIT_MAP = { j: "z", q: "c", x: "s" };
  const YU_FINAL_MAP = { u: "yu", un: "yun", ud: "yut" };
  const Y_U_FINAL_MAP = { u: "yu", un: "yun", ud: "yut", ug: "uk", ung: "ung" };
  const GZ_FINAL_TO_JP = {
    a: "aa", ai: "aai", ao: "aau", am: "aam", an: "aan", ang: "aang", ab: "aap", ad: "aat", ag: "aak",
    e: "e", ei: "ai", eo: "au", em: "am", en: "an", eng: "ang", eb: "ap", ed: "at", eg: "ak",
    "é": "e", "éi": "ei", "ém": "em", "én": "en", "éng": "eng", "éb": "ep", "éd": "et", "ég": "ek", "éo": "eu",
    "ê": "oe", "êu": "eoi", "ên": "eon", "êd": "eot", "êng": "oeng", "êg": "oek",
    i: "i", iu: "iu", im: "im", in: "in", ing: "ing", ib: "ip", id: "it", ig: "ik",
    o: "o", oi: "oi", ou: "ou", on: "on", ong: "ong", od: "ot", og: "ok",
    u: "u", ui: "ui", un: "un", ung: "ung", ud: "ut", ug: "uk",
    "ü": "yu", "ün": "yun", "üd": "yut"
  };

  const hasOwn = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);

  // ==================== 資料初始化與音頻映射注入 ====================
  function entryKey(entry) {
    const prefix = entry.part === "下編" ? "F" : "S";
    return prefix + String(entry.code).padStart(3, "0");
  }

  const allEntries = [];
  const allPhrases = [];

  (function initHandbookData(hb, map) {
    const hasMap = Boolean(map && typeof map === "object");
    hb.chapters.forEach((chapter) => {
      (chapter.entries || []).forEach((entry) => {
        entry.part = chapter.part;
        entry.chapterId = chapter.id;
        entry.chapterTitle = chapter.title;
        const key = entryKey(entry);
        entry._key = key;

        if (hasMap) {
          if (map[`${key}:full`]) entry.fullAudio = map[`${key}:full`];
          (entry.dialogues || []).forEach((line, idx) => {
            const spec = map[`${key}:line:${idx}`];
            if (spec) line.audio = spec;
          });
        }

        allEntries.push(entry);

        (entry.notes || []).forEach((note) => {
          allPhrases.push({
            term: note.term || "",
            pinyin: note.pinyin || "",
            desc: note.desc || "",
            example: note.example || "",
            entryKey: key,
            entryCode: String(entry.code).padStart(3, "0"),
            entryTitle: entry.title || "",
            part: chapter.part,
            chapterId: chapter.id,
            chapterTitle: chapter.title,
            subcategory: entry.subcategory || ""
          });
        });
      });
    });
  })(data, window.HANDBOOK_AUDIO_MAP);

  // ==================== 廣拼 → 粵拼轉換引擎（含變調支援） ====================
  function convertSyllableGzToJp(rawBase) {
    if (!rawBase) return null;
    const isCap = rawBase[0] !== rawBase[0].toLowerCase();
    const cap = (s) => (isCap && s ? s[0].toUpperCase() + s.slice(1) : s);

    const lower = rawBase.toLowerCase();
    if (lower === "ceon") return cap("ceon");

    let s = lower.replace(/í/g, "i").replace(/[èē]/g, "ê");
    if (s === "cén" || s === "yén" || s === "gég" || s === "yég") s = s.replace("é", "ê");
    else if (s === "heu") s = "hêu";

    if (s === "m" || s === "ng") return cap(s);

    let init = "";
    let fin = s;
    if (/^(?:gu|ku)[aeoéê]/.test(s)) {
      init = s[0] + "w";
      fin = s.slice(2);
    } else if (s.startsWith("ng") && s.length > 2) {
      init = "ng";
      fin = s.slice(2);
    } else if (s.startsWith("ch") && hasOwn(GZ_FINAL_TO_JP, s.slice(2))) {
      init = "c";
      fin = s.slice(2);
    } else if (/^[bpmfdtnlgkhzcsjqxyw]/.test(s)) {
      init = s[0];
      fin = s.slice(1);
    }

    if (JQX_INIT_MAP[init]) {
      const jpInit = JQX_INIT_MAP[init];
      if (YU_FINAL_MAP[fin]) return cap(jpInit + YU_FINAL_MAP[fin]);
      init = jpInit;
    } else if (init === "y") {
      if (Y_U_FINAL_MAP[fin]) return cap("j" + Y_U_FINAL_MAP[fin]);
      init = "j";
    }

    const mappedFin = GZ_FINAL_TO_JP[fin];
    return mappedFin ? cap(init + mappedFin) : null;
  }

  function toJp(str) {
    if (!str || state.pinyinScheme !== "jp") return str || "";
    const text = String(str);
    const re = /([A-Za-zêéüèēíÊÉÜ]+)([¹²³⁴⁵⁶]+(?:[⁻-][¹²³⁴⁵⁶]+)?)/g;
    const nextRe = /^[A-Za-zêéüèēíÊÉÜ]+[¹²³⁴⁵⁶]/;
    return text.replace(re, (match, base, toneRaw, offset) => {
      const jp = convertSyllableGzToJp(base);
      if (!jp) return match;
      const tone = toneRaw.replace(/[¹²³⁴⁵⁶⁻]/g, (c) => SUP_TONE_MAP[c] || c);
      return jp + tone + (nextRe.test(text.slice(offset + match.length)) ? "-" : "");
    });
  }

  function getSortLetter(phrase) {
    const py = String(state.pinyinScheme === "jp" ? toJp(phrase.pinyin) : phrase.pinyin).trim();
    const m = py.match(/[A-Za-z]/);
    return m ? m[0].toUpperCase() : "#";
  }

  // ==================== 狀態管理與 DOM 參照 ====================
  function loadPrefs() {
    try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}"); }
    catch { return {}; }
  }

  function savePrefs() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        chapterId: state.currentChapterId,
        pinyinScheme: state.pinyinScheme,
        maskMode: state.maskMode
      }));
    } catch {}
  }

  const saved = loadPrefs();
  const state = {
    viewMode: "chapter", // "chapter" | "phrases"
    currentChapterId: data.chapters.some((c) => c.id === saved.chapterId) ? saved.chapterId : data.chapters[0].id,
    chapterSubTab: "entries", // "entries" | "chapterPhrases"
    currentSubcat: "全部",
    currentAlpha: "ALL",
    searchQuery: "",
    pinyinScheme: saved.pinyinScheme === "jp" ? "jp" : "gz",
    maskMode: MASK_MODES.some((m) => m.key === saved.maskMode) ? saved.maskMode : "none",

    // 音頻播放狀態
    loadedFilePath: "",
    playToken: 0,
    segmentStart: 0,
    segmentEnd: null,
    isSeeking: false,
    seekGuardTimer: null,
    currentPlayingEl: null,
    playAllBtn: null,
    playQueue: [],
    rafId: null,
    toastTimer: null
  };

  const audio = new Audio();
  audio.preload = "auto";

  const $ = (id) => document.getElementById(id);
  const els = {
    bookTitle: $("bookTitle"),
    bookSubtitle: $("bookSubtitle"),
    chapterNav: $("chapterNav"),
    phraseIndexNavBtn: $("phraseIndexNavBtn"),
    phraseCountBadge: $("phraseCountBadge"),
    mainContainer: $("mainContainer"),
    globalSearchInput: $("globalSearchInput"),
    clearSearchBtn: $("clearSearchBtn"),
    maskModeBtn: $("maskModeBtn"),
    pinyinSchemeBtn: $("pinyinSchemeBtn"),
    sidebar: $("sidebar"),
    sidebarOverlay: $("sidebarOverlay"),
    menuToggleBtn: $("menuToggleBtn"),
    closeSidebarBtn: $("closeSidebarBtn"),
    miniPlayer: $("miniPlayer"),
    miniPlayerText: $("miniPlayerText"),
    miniProgressFill: $("miniProgressFill"),
    miniStopBtn: $("miniStopBtn"),
    toast: $("toast")
  };

  function esc(str) {
    if (str === null || str === undefined) return "";
    return String(str)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;")
      .replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  function showToast(msg) {
    clearTimeout(state.toastTimer);
    els.toast.textContent = msg;
    els.toast.classList.add("show");
    state.toastTimer = setTimeout(() => els.toast.classList.remove("show"), 2400);
  }

  function parseTimeToSeconds(str) {
    if (!str) return null;
    const clean = str.trim();
    if (!clean.includes(":")) {
      const n = parseFloat(clean);
      return Number.isNaN(n) ? null : n;
    }
    const p = clean.split(":").map(Number);
    if (p.some(Number.isNaN)) return null;
    if (p.length === 2) return p[0] * 60 + p[1];
    if (p.length === 3) return p[0] * 3600 + p[1] * 60 + p[2];
    return null;
  }

  // ==================== 音頻播放引擎（rAF + timeupdate + 佇列連播） ====================
  function cancelPlaybackLoop() {
    if (state.rafId !== null) {
      cancelAnimationFrame(state.rafId);
      state.rafId = null;
    }
  }

  function clearSeekGuard() {
    if (state.seekGuardTimer !== null) {
      clearTimeout(state.seekGuardTimer);
      state.seekGuardTimer = null;
    }
  }

  function armSeekGuard(token) {
    clearSeekGuard();
    state.seekGuardTimer = setTimeout(() => {
      if (state.playToken !== token) return;
      state.isSeeking = false;
      audio.muted = false;
    }, 350);
  }

  function finishCurrentSegment() {
    if (state.playQueue.length > 0) {
      const next = state.playQueue.shift();
      playSegment(next.src, next.el, next.label, true, true);
      return;
    }
    stopAudio();
  }

  function checkSegmentBounds(token) {
    if (state.playToken !== token || audio.paused || audio.seeking) return;
    if (state.isSeeking) {
      if (Math.abs(audio.currentTime - state.segmentStart) < 1.5) {
        state.isSeeking = false;
        audio.muted = false;
        clearSeekGuard();
      } else {
        return;
      }
    }
    const effEnd = state.segmentEnd !== null ? state.segmentEnd : (audio.duration || 0);
    const span = effEnd - state.segmentStart;
    if (span > 0) {
      const pct = Math.min(100, Math.max(0, ((audio.currentTime - state.segmentStart) / span) * 100));
      els.miniProgressFill.style.width = pct + "%";
    }
    if (state.segmentEnd !== null && audio.currentTime >= state.segmentEnd) {
      finishCurrentSegment();
    }
  }

  function startPlaybackLoop(token) {
    cancelPlaybackLoop();
    function tick() {
      if (state.playToken !== token || audio.paused) {
        state.rafId = null;
        return;
      }
      checkSegmentBounds(token);
      if (state.playToken === token && !audio.paused) state.rafId = requestAnimationFrame(tick);
    }
    state.rafId = requestAnimationFrame(tick);
  }

  function setElPlaying(el, playing) {
    if (!el) return;
    el.classList.toggle("is-playing", playing);
    const icon = el.querySelector(".js-play-icon");
    if (icon) icon.textContent = playing ? "■" : "▶";
  }

  function stopAudio() {
    state.playToken += 1;
    state.isSeeking = false;
    state.segmentEnd = null;
    state.playQueue = [];
    cancelPlaybackLoop();
    clearSeekGuard();
    audio.pause();
    audio.muted = false;
    setElPlaying(state.currentPlayingEl, false);
    state.currentPlayingEl = null;
    if (state.playAllBtn) {
      state.playAllBtn.textContent = "▶ 連播本例";
      state.playAllBtn = null;
    }
    els.miniPlayer.classList.remove("show");
    els.miniProgressFill.style.width = "0%";
    document.body.classList.remove("audio-active");
  }

  function playSegment(src, targetEl, labelText, isPlayAll, fromQueue) {
    if (!isPlayAll && state.currentPlayingEl === targetEl && !audio.paused) {
      stopAudio();
      return;
    }

    const token = ++state.playToken;
    cancelPlaybackLoop();
    clearSeekGuard();
    audio.pause();

    if (!fromQueue) state.playQueue = [];
    if (!isPlayAll && state.playAllBtn) {
      state.playAllBtn.textContent = "▶ 連播本例";
      state.playAllBtn = null;
    }
    setElPlaying(state.currentPlayingEl, false);

    if (!src) {
      stopAudio();
      showToast("尚未配置此段錄音（請於 audio-map.js 填入路徑）");
      return;
    }

    const [rawPath, startStr, endStr] = src.split("|");
    const filePath = rawPath.trim();
    const parsedStart = parseTimeToSeconds(startStr);
    const startTime = parsedStart !== null ? parsedStart : 0;
    const endTime = parseTimeToSeconds(endStr);

    state.segmentStart = startTime;
    state.segmentEnd = endTime;
    state.currentPlayingEl = targetEl;
    setElPlaying(targetEl, true);

    els.miniPlayerText.textContent = labelText || "正在播放錄音...";
    els.miniProgressFill.style.width = "0%";
    els.miniPlayer.classList.add("show");
    document.body.classList.add("audio-active");

    if (state.loadedFilePath === filePath && audio.readyState >= 1) {
      audio.muted = false;
      if (Math.abs(audio.currentTime - startTime) > 0.03) {
        state.isSeeking = true;
        audio.currentTime = startTime;
        armSeekGuard(token);
      } else {
        state.isSeeking = false;
      }
    } else {
      state.loadedFilePath = filePath;
      state.isSeeking = startTime > 0;
      audio.muted = startTime > 0;
      audio.src = filePath;
      audio.load();
      audio.addEventListener("loadedmetadata", () => {
        if (state.playToken !== token) return;
        if (startTime > 0) {
          audio.currentTime = startTime;
          armSeekGuard(token);
        } else {
          state.isSeeking = false;
          audio.muted = false;
        }
      }, { once: true });
    }

    const playPromise = audio.play();
    startPlaybackLoop(token);

    if (playPromise && typeof playPromise.then === "function") {
      playPromise
        .then(() => {
          if (state.playToken !== token) return;
          if (!audio.seeking && Math.abs(audio.currentTime - startTime) < 1.0) {
            state.isSeeking = false;
            audio.muted = false;
            clearSeekGuard();
          }
          startPlaybackLoop(token);
        })
        .catch((err) => {
          if (state.playToken !== token || (err && err.name === "AbortError")) return;
          stopAudio();
          showToast("找不到音頻文件：" + filePath);
        });
    }
  }

  audio.addEventListener("play", () => startPlaybackLoop(state.playToken));
  audio.addEventListener("seeked", () => { state.isSeeking = false; audio.muted = false; clearSeekGuard(); });
  audio.addEventListener("timeupdate", () => checkSegmentBounds(state.playToken));
  audio.addEventListener("ended", finishCurrentSegment);
  audio.addEventListener("error", () => {
    if (!state.loadedFilePath) return;
    const badPath = state.loadedFilePath;
    state.loadedFilePath = "";
    stopAudio();
    showToast("音頻載入失敗：" + badPath);
  });

  function startPlayEntry(btn) {
    if (state.playAllBtn === btn) {
      stopAudio();
      return;
    }
    const card = btn.closest(".entry-card");
    const fullSrc = (btn.dataset.audio || "").trim();
    const label = btn.dataset.label || "會話連播";

    if (fullSrc) {
      stopAudio();
      state.playAllBtn = btn;
      btn.textContent = "■ 停止連播";
      playSegment(fullSrc, btn, label, true, false);
      return;
    }

    // 若未單獨指定 :full，則自動順序連播該卡片內已配置音頻的句子
    const rows = Array.from(card.querySelectorAll(".dialogue-row")).filter((r) => (r.dataset.audio || "").trim());
    if (!rows.length) {
      showToast("本例尚未配置錄音（請於 audio-map.js 填入路徑）");
      return;
    }
    stopAudio();
    state.playAllBtn = btn;
    btn.textContent = "■ 停止連播";
    const queue = rows.map((r) => ({ src: r.dataset.audio.trim(), el: r, label: r.dataset.label || label }));
    const first = queue.shift();
    state.playQueue = queue;
    playSegment(first.src, first.el, first.label, true, true);
  }

  // ==================== 視圖元件渲染 ====================
  function renderEntryCard(entry, showOrigin) {
    const codeStr = String(entry.code).padStart(3, "0");
    const originTag = showOrigin
      ? `<span class="entry-subcat-pill">${esc(entry.part)} · ${esc(entry.chapterTitle)}</span>`
      : "";

    const dialoguesHtml = (entry.dialogues || []).map((line, i) => `
      <div class="dialogue-row interactive-tile js-audio-trigger"
           data-audio="${esc(line.audio || "")}"
           data-label="${esc(codeStr + " " + entry.title + " · " + (line.cantonese || "").slice(0, 14))}">
        <div class="audio-circle js-play-icon">▶</div>
        <div class="dialogue-content">
          <div class="dialogue-top-line">
            <span class="role-dot role-${i % 3}" aria-hidden="true"></span>
            <div class="text-cantonese">${esc(line.cantonese || "")}</div>
          </div>
          ${line.pinyin ? `<div class="text-pinyin">${esc(toJp(line.pinyin))}</div>` : ""}
          ${line.mandarin ? `<div class="text-mandarin">${esc(line.mandarin)}</div>` : ""}
        </div>
      </div>`).join("");

    const notesHtml = (entry.notes || []).map((n) => `
      <div class="note-card">
        <div class="note-head">
          <span class="note-term-badge">${esc(n.term || "")}</span>
          ${n.pinyin ? `<span class="note-pinyin">${esc(toJp(n.pinyin))}</span>` : ""}
        </div>
        ${n.desc ? `<div class="note-desc">${esc(toJp(n.desc))}</div>` : ""}
        ${n.example ? `<div class="note-example"><span class="example-tag">例</span>${esc(toJp(n.example))}</div>` : ""}
      </div>`).join("");

    return `
      <article class="entry-card" id="entry-${esc(entry._key)}" data-entry-key="${esc(entry._key)}">
        <div class="entry-head">
          <div class="entry-head-left">
            <span class="entry-code">${esc(codeStr)}</span>
            ${originTag}
            ${entry.subcategory ? `<span class="entry-subcat-pill">${esc(entry.subcategory)}</span>` : ""}
            <h3 class="entry-title">${esc(entry.title || "")}</h3>
          </div>
          <button type="button" class="pill-btn accent-btn js-play-entry"
                  data-audio="${esc(entry.fullAudio || "")}"
                  data-label="${esc(codeStr + " " + entry.title + "（整例連播）")}">▶ 連播本例</button>
        </div>
        <div class="entry-body">
          <div class="entry-dialogues">${dialoguesHtml}</div>
          <aside class="entry-notes">
            <div class="notes-col-label">慣用詞組注解</div>
            ${notesHtml || `<div class="note-desc" style="color:var(--ink-muted)">暫無詞組注解</div>`}
          </aside>
        </div>
      </article>`;
  }

  function renderPhraseCard(p) {
    return `
      <div class="phrase-index-card">
        <div class="note-head">
          <span class="note-term-badge">${esc(p.term)}</span>
          ${p.pinyin ? `<span class="note-pinyin">${esc(toJp(p.pinyin))}</span>` : ""}
        </div>
        ${p.desc ? `<div class="note-desc">${esc(toJp(p.desc))}</div>` : ""}
        ${p.example ? `<div class="note-example"><span class="example-tag">例</span>${esc(toJp(p.example))}</div>` : ""}
        <button type="button" class="phrase-jump-btn js-jump-entry"
                data-chapter-id="${esc(p.chapterId)}"
                data-entry-key="${esc(p.entryKey)}">
          ${esc(p.part)} ${esc(p.entryCode)} · ${esc(p.entryTitle)} →
        </button>
      </div>`;
  }

  // ==================== 導航與主視圖渲染 ====================
  function renderNav() {
    els.phraseCountBadge.textContent = String(allPhrases.length);
    els.phraseIndexNavBtn.classList.toggle("active", state.viewMode === "phrases" && !state.searchQuery);

    els.chapterNav.innerHTML = PARTS.map((partObj) => {
      const partChapters = data.chapters.filter((c) => c.part === partObj.key);
      if (!partChapters.length) return "";
      return `<div class="nav-group-title">${esc(partObj.label)}</div>` + partChapters.map((ch) => {
        const active = state.viewMode === "chapter" && !state.searchQuery && ch.id === state.currentChapterId;
        const count = (ch.entries || []).length;
        return `
          <button type="button" class="nav-item ${active ? "active" : ""}" data-chapter-id="${esc(ch.id)}">
            <span class="nav-num">${esc(ch.num)}</span>
            <span class="nav-label-wrap">
              <span>${esc(ch.title)}</span>
              <span class="nav-range">${esc(ch.range || "")}</span>
            </span>
            <span class="nav-badge-count">${count}</span>
          </button>`;
      }).join("");
    }).join("");
  }

  function renderSearchResults() {
    const q = state.searchQuery.trim().toLowerCase();
    const matched = allEntries.filter((entry) => {
      const code = String(entry.code).padStart(3, "0");
      if (code.includes(q) || entry._key.toLowerCase().includes(q)) return true;
      if ((entry.title || "").toLowerCase().includes(q)) return true;
      if ((entry.subcategory || "").toLowerCase().includes(q)) return true;
      if ((entry.dialogues || []).some((d) =>
        (d.cantonese || "").toLowerCase().includes(q) ||
        (d.mandarin || "").toLowerCase().includes(q) ||
        (d.pinyin || "").toLowerCase().includes(q) ||
        toJp(d.pinyin || "").toLowerCase().includes(q)
      )) return true;
      if ((entry.notes || []).some((n) =>
        (n.term || "").toLowerCase().includes(q) ||
        (n.desc || "").toLowerCase().includes(q) ||
        (n.example || "").toLowerCase().includes(q) ||
        (n.pinyin || "").toLowerCase().includes(q) ||
        toJp(n.pinyin || "").toLowerCase().includes(q)
      )) return true;
      return false;
    });

    els.mainContainer.innerHTML = `
      <div class="search-summary">
        <span>搜尋「<strong>${esc(state.searchQuery)}</strong>」：共找到 <strong>${matched.length}</strong> 條會話</span>
        <button type="button" class="pill-btn js-clear-search">返回章節</button>
      </div>
      ${matched.length
        ? `<div class="entries-list">${matched.map((e) => renderEntryCard(e, true)).join("")}</div>`
        : `<div class="empty-slot">暫未在已錄入的條目中找到「${esc(state.searchQuery)}」。<br />可嘗試輸入簡短關鍵詞、編號（如 001）或拼音檢索。</div>`}`;
  }

  function renderPhraseIndexView() {
    const groups = new Map();
    allPhrases.forEach((p) => {
      const letter = getSortLetter(p);
      if (!groups.has(letter)) groups.set(letter, []);
      groups.get(letter).push(p);
    });
    const letters = Array.from(groups.keys()).sort();
    if (state.currentAlpha !== "ALL" && !groups.has(state.currentAlpha)) {
      state.currentAlpha = "ALL";
    }

    const alphaBarHtml = `
      <div class="alpha-bar">
        <button type="button" class="alpha-btn ${state.currentAlpha === "ALL" ? "active" : ""}" data-alpha="ALL">全部 (${allPhrases.length})</button>
        ${letters.map((l) => `
          <button type="button" class="alpha-btn ${state.currentAlpha === l ? "active" : ""}" data-alpha="${esc(l)}">${esc(l)}</button>
        `).join("")}
      </div>`;

    const displayLetters = state.currentAlpha === "ALL" ? letters : [state.currentAlpha];
    const bodyHtml = displayLetters.length ? displayLetters.map((l) => `
      <div class="alpha-group-title">${esc(l)}</div>
      <div class="phrase-grid">${groups.get(l).map(renderPhraseCard).join("")}</div>
    `).join("") : `<div class="empty-slot">尚未錄入詞組條目。</div>`;

    els.mainContainer.innerHTML = `
      <header class="lesson-header">
        <div class="lesson-title-group">
          <span class="lesson-meta">全書索引</span>
          <h2 class="lesson-title">慣用詞組音序索引</h2>
          <span class="lesson-range-tag">${state.pinyinScheme === "jp" ? "按香港粵拼首字母排序" : "按《廣州話拼音方案》首字母排序"}</span>
        </div>
      </header>
      <section class="section-card">
        ${alphaBarHtml}
        ${bodyHtml}
      </section>`;
  }

  function renderChapterView() {
    const idx = Math.max(0, data.chapters.findIndex((c) => c.id === state.currentChapterId));
    const chapter = data.chapters[idx];
    const prev = idx > 0 ? data.chapters[idx - 1] : null;
    const next = idx < data.chapters.length - 1 ? data.chapters[idx + 1] : null;
    const entries = chapter.entries || [];

    // 小類統計
    const subcatCounts = new Map();
    entries.forEach((e) => {
      const sc = e.subcategory || "未分類";
      subcatCounts.set(sc, (subcatCounts.get(sc) || 0) + 1);
    });
    const subcats = Array.from(new Set([...(chapter.subcategories || []), ...subcatCounts.keys()]));
    if (state.currentSubcat !== "全部" && !subcats.includes(state.currentSubcat)) {
      state.currentSubcat = "全部";
    }

    const filteredEntries = state.currentSubcat === "全部"
      ? entries
      : entries.filter((e) => e.subcategory === state.currentSubcat);

    const chapterPhrases = [];
    filteredEntries.forEach((e) => {
      (e.notes || []).forEach((n) => {
        chapterPhrases.push({
          ...n,
          entryKey: e._key,
          entryCode: String(e.code).padStart(3, "0"),
          entryTitle: e.title,
          part: chapter.part,
          chapterId: chapter.id
        });
      });
    });

    const subcatBarHtml = subcats.length ? `
      <div class="subcat-bar" role="tablist" aria-label="小類篩選">
        <button type="button" class="subcat-chip ${state.currentSubcat === "全部" ? "active" : ""}" data-subcat="全部">
          <span>全部</span><span class="subcat-chip-cnt">${entries.length}</span>
        </button>
        ${subcats.map((sc) => {
          const cnt = subcatCounts.get(sc) || 0;
          return `
            <button type="button" class="subcat-chip ${state.currentSubcat === sc ? "active" : ""} ${cnt === 0 ? "is-empty" : ""}" data-subcat="${esc(sc)}">
              <span>${esc(sc)}</span>${cnt > 0 ? `<span class="subcat-chip-cnt">${cnt}</span>` : ""}
            </button>`;
        }).join("")}
      </div>` : "";

    let contentHtml = "";
    if (state.chapterSubTab === "chapterPhrases") {
      contentHtml = chapterPhrases.length
        ? `<section class="section-card"><div class="phrase-grid">${chapterPhrases.map(renderPhraseCard).join("")}</div></section>`
        : `<div class="empty-slot">「${esc(chapter.title)}${state.currentSubcat !== "全部" ? " · " + esc(state.currentSubcat) : ""}」暫未錄入慣用詞組。</div>`;
    } else {
      contentHtml = filteredEntries.length
        ? `<div class="entries-list">${filteredEntries.map((e) => renderEntryCard(e, false)).join("")}</div>`
        : `<div class="empty-slot">
            <strong>「${esc(chapter.title)}${state.currentSubcat !== "全部" ? " · " + esc(state.currentSubcat) : ""}」尚未錄入會話條目</strong><br />
            在 <code>data.js</code> 對應章節的 <code>entries</code> 陣列中依模板填入即可自動呈現。
          </div>`;
    }

    els.mainContainer.innerHTML = `
      <header class="lesson-header">
        <div class="lesson-title-group">
          <span class="lesson-meta">${esc(chapter.part)} · 第 ${esc(chapter.num)} 章</span>
          <h2 class="lesson-title">${esc(chapter.title)}</h2>
          ${chapter.range ? `<span class="lesson-range-tag">編號 ${esc(chapter.range)}</span>` : ""}
        </div>
        <div class="view-switch-bar">
          <button type="button" class="pill-btn ${state.chapterSubTab === "entries" ? "active" : ""} js-subtab" data-subtab="entries">💬 會話視圖</button>
          <button type="button" class="pill-btn ${state.chapterSubTab === "chapterPhrases" ? "active" : ""} js-subtab" data-subtab="chapterPhrases">🏷️ 詞組速覽 (${chapterPhrases.length})</button>
        </div>
      </header>
      ${subcatBarHtml}
      ${contentHtml}
      <div class="lesson-footer-nav">
        <button type="button" class="pill-btn js-chapter-jump" data-chapter-id="${prev ? esc(prev.id) : ""}" ${prev ? "" : "disabled"}>
          ← ${prev ? esc(prev.part + " · " + prev.title) : "已到第一章"}
        </button>
        <button type="button" class="pill-btn accent-btn js-chapter-jump" data-chapter-id="${next ? esc(next.id) : ""}" ${next ? "" : "disabled"}>
          ${next ? esc(next.part + " · " + next.title) : "已是最後一章"} →
        </button>
      </div>`;
  }

  function renderMain() {
    if (state.searchQuery.trim()) renderSearchResults();
    else if (state.viewMode === "phrases") renderPhraseIndexView();
    else renderChapterView();
  }

  // ==================== 交互與事件監聽 ====================
  function syncTopbarUI() {
    const isJp = state.pinyinScheme === "jp";
    els.pinyinSchemeBtn.textContent = isJp ? "粵拼" : "廣拼";
    els.pinyinSchemeBtn.classList.toggle("active", isJp);

    const maskDef = MASK_MODES.find((m) => m.key === state.maskMode) || MASK_MODES[0];
    els.maskModeBtn.textContent = maskDef.label;
    els.maskModeBtn.classList.toggle("active", state.maskMode !== "none");
    document.body.classList.toggle("mask-mandarin", state.maskMode === "mandarin");
    document.body.classList.toggle("mask-pinyin", state.maskMode === "pinyin");
  }

  function openSidebar() {
    els.sidebar.classList.add("open");
    els.sidebarOverlay.classList.add("show");
  }

  function closeSidebar() {
    els.sidebar.classList.remove("open");
    els.sidebarOverlay.classList.remove("show");
  }

  function switchChapter(chapterId, scrollEntryKey) {
    if (!chapterId) return;
    stopAudio();
    state.viewMode = "chapter";
    state.currentChapterId = chapterId;
    state.chapterSubTab = "entries";
    state.currentSubcat = "全部";
    state.searchQuery = "";
    els.globalSearchInput.value = "";
    els.clearSearchBtn.hidden = true;
    savePrefs();
    renderNav();
    renderMain();
    closeSidebar();

    if (scrollEntryKey) {
      requestAnimationFrame(() => {
        const target = document.getElementById("entry-" + scrollEntryKey);
        if (target) {
          target.scrollIntoView({ behavior: "smooth", block: "start" });
          target.classList.add("is-highlight");
          setTimeout(() => target.classList.remove("is-highlight"), 1600);
        }
      });
    } else {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }

  els.chapterNav.addEventListener("click", (e) => {
    const btn = e.target.closest(".nav-item");
    if (btn) switchChapter(btn.dataset.chapterId);
  });

  els.phraseIndexNavBtn.addEventListener("click", () => {
    stopAudio();
    state.viewMode = "phrases";
    state.searchQuery = "";
    els.globalSearchInput.value = "";
    els.clearSearchBtn.hidden = true;
    renderNav();
    renderMain();
    closeSidebar();
    window.scrollTo({ top: 0, behavior: "smooth" });
  });

  els.globalSearchInput.addEventListener("input", () => {
    state.searchQuery = els.globalSearchInput.value;
    els.clearSearchBtn.hidden = !state.searchQuery;
    renderNav();
    renderMain();
  });

  function clearSearch() {
    state.searchQuery = "";
    els.globalSearchInput.value = "";
    els.clearSearchBtn.hidden = true;
    renderNav();
    renderMain();
  }

  els.clearSearchBtn.addEventListener("click", clearSearch);

  els.mainContainer.addEventListener("click", (e) => {
    const t = e.target;

    const clearBtn = t.closest(".js-clear-search");
    if (clearBtn) { clearSearch(); return; }

    const subcatBtn = t.closest(".subcat-chip");
    if (subcatBtn) {
      stopAudio();
      state.currentSubcat = subcatBtn.dataset.subcat;
      renderMain();
      return;
    }

    const subtabBtn = t.closest(".js-subtab");
    if (subtabBtn) {
      stopAudio();
      state.chapterSubTab = subtabBtn.dataset.subtab;
      renderMain();
      return;
    }

    const alphaBtn = t.closest(".alpha-btn");
    if (alphaBtn) {
      state.currentAlpha = alphaBtn.dataset.alpha;
      renderMain();
      return;
    }

    const jumpEntryBtn = t.closest(".js-jump-entry");
    if (jumpEntryBtn) {
      switchChapter(jumpEntryBtn.dataset.chapterId, jumpEntryBtn.dataset.entryKey);
      return;
    }

    const chapterJumpBtn = t.closest(".js-chapter-jump");
    if (chapterJumpBtn && !chapterJumpBtn.disabled && chapterJumpBtn.dataset.chapterId) {
      switchChapter(chapterJumpBtn.dataset.chapterId);
      return;
    }

    const playEntryBtn = t.closest(".js-play-entry");
    if (playEntryBtn) {
      startPlayEntry(playEntryBtn);
      return;
    }

    const audioTrigger = t.closest(".js-audio-trigger");
    if (audioTrigger) {
      if (state.maskMode !== "none") {
        audioTrigger.classList.toggle("is-revealed");
      }
      if ((audioTrigger.dataset.audio || "").trim()) {
        playSegment(audioTrigger.dataset.audio, audioTrigger, audioTrigger.dataset.label, false, false);
      } else if (state.maskMode === "none") {
        showToast("尚未配置此句錄音（請於 audio-map.js 填入路徑）");
      }
    }
  });

  els.pinyinSchemeBtn.addEventListener("click", () => {
    stopAudio();
    state.pinyinScheme = state.pinyinScheme === "gz" ? "jp" : "gz";
    syncTopbarUI();
    savePrefs();
    renderMain();
    showToast(state.pinyinScheme === "jp" ? "已切換為通用香港粵拼（Jyutping）" : "已切換為《廣州話拼音方案》");
  });

  els.maskModeBtn.addEventListener("click", () => {
    const idx = MASK_MODES.findIndex((m) => m.key === state.maskMode);
    const next = MASK_MODES[(idx + 1) % MASK_MODES.length];
    state.maskMode = next.key;
    syncTopbarUI();
    savePrefs();
    showToast(next.toast);
  });

  els.miniStopBtn.addEventListener("click", stopAudio);
  els.menuToggleBtn.addEventListener("click", openSidebar);
  els.closeSidebarBtn.addEventListener("click", closeSidebar);
  els.sidebarOverlay.addEventListener("click", closeSidebar);

  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    if (els.sidebar.classList.contains("open")) closeSidebar();
    else if (!audio.paused) stopAudio();
    else if (state.searchQuery) clearSearch();
  });

  els.bookTitle.textContent = data.bookTitle || "粵語會話寶典";
  els.bookSubtitle.textContent = data.bookSubtitle || "";
  syncTopbarUI();
  renderNav();
  renderMain();
})();
