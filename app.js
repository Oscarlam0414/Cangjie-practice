(() => {
  "use strict";

  const STORAGE_KEY = "cangjie_studio_state_v1";
  const KB_ROWS = [
    ["q", "w", "e", "r", "t", "y", "u", "i", "o", "p"],
    ["a", "s", "d", "f", "g", "h", "j", "k", "l"],
    ["z", "x", "c", "v", "b", "n", "m"]
  ];

  const TAB_TITLES = {
    practice: "倉頡拆碼練習",
    keydrill: "字母鍵位練習",
    speed: "限時／計數測速",
    article: "文章跟打練習",
    radicals: "倉頡字根表",
    stats: "錯題與進度",
    dict: "字庫編輯"
  };

  const DIFF_CHARS = [
    "昨", "假", "面", "非", "黃", "鬼", "應", "廣", "條", "修",
    "然", "既", "靈", "曆", "歷", "屬", "兔", "卑", "禿", "牙",
    "盒", "醜", "塊", "魂", "霞", "蝦", "乍", "犀", "贏"
  ];

  const state = {
    dict: null,
    content: null,
    keyToRad: {},
    keyToCat: {},
    method: "cangjie",
    version: "both",
    keyLabel: "both",
    showHints: true,
    theme: "light",
    activeTab: "practice",

    buffer: "",

    practiceScope: "char",
    practiceTarget: "",
    practiceIdx: 0,
    practiceStreak: 0,
    practiceCorrect: 0,
    practiceAttempts: 0,

    drillType: "basic",
    drillTargetKey: "a",
    drillPromptText: "日",
    drillStreak: 0,
    drillCorrect: 0,
    drillAttempts: 0,

    speedMode: "time60",
    speedRunning: false,
    speedTimerId: null,
    speedStartTime: 0,
    speedTimeLeft: 60,
    speedTargetTotal: 0,
    speedQueue: [],
    speedDone: 0,
    speedAttempts: 0,

    articleIdx: 0,
    articlePos: 0,
    articleStartTime: 0,
    articleAttempts: 0,

    reviewActive: false,
    reviewQueue: [],
    reviewIdx: 0,

    customDict: {},
    deletedChars: [],
    customWords: [],
    deletedWords: [],
    customArticles: [],
    deletedArticles: [],
    progress: {
      totalTyped: 0,
      totalAttempts: 0,
      bestWpm: 0,
      mistakes: {}
    }
  };

  function loadSavedState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed.method) state.method = parsed.method;
      if (parsed.version) state.version = parsed.version;
      if (parsed.keyLabel) state.keyLabel = parsed.keyLabel;
      if (typeof parsed.showHints === "boolean") state.showHints = parsed.showHints;
      if (parsed.theme) state.theme = parsed.theme;
      if (parsed.customDict) state.customDict = parsed.customDict;
      if (Array.isArray(parsed.deletedChars)) state.deletedChars = parsed.deletedChars;
      if (Array.isArray(parsed.customWords)) state.customWords = parsed.customWords;
      if (Array.isArray(parsed.deletedWords)) state.deletedWords = parsed.deletedWords;
      if (Array.isArray(parsed.customArticles)) state.customArticles = parsed.customArticles;
      if (Array.isArray(parsed.deletedArticles)) state.deletedArticles = parsed.deletedArticles;
      if (parsed.progress) {
        state.progress = {
          totalTyped: Number(parsed.progress.totalTyped) || 0,
          totalAttempts: Number(parsed.progress.totalAttempts) || 0,
          bestWpm: Number(parsed.progress.bestWpm) || 0,
          mistakes: parsed.progress.mistakes || {}
        };
      }
    } catch (_) {}
  }

  function saveState() {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          method: state.method,
          version: state.version,
          keyLabel: state.keyLabel,
          showHints: state.showHints,
          theme: state.theme,
          customDict: state.customDict,
          deletedChars: state.deletedChars,
          customWords: state.customWords,
          deletedWords: state.deletedWords,
          customArticles: state.customArticles,
          deletedArticles: state.deletedArticles,
          progress: state.progress
        })
      );
    } catch (_) {}
  }

  function showToast(msg) {
    const el = document.getElementById("toast");
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => el.classList.remove("show"), 2000);
  }

  function getDisplayRad(k) {
    if (k === "z") return "重";
    return state.keyToRad[k] || k.toUpperCase();
  }

  function toRadicals(code) {
    return code.split("").map((k) => getDisplayRad(k)).join(" ");
  }

  function getValidCodesForChar(ch) {
    const entry = state.dict.characters[ch];
    if (!entry) return [];
    const rawCodes = new Set();
    if (state.version === "cj3" || state.version === "both") rawCodes.add(entry.cj3);
    if (state.version === "cj5" || state.version === "both") rawCodes.add(entry.cj5);

    if (state.method === "quick") {
      const quickCodes = new Set();
      rawCodes.forEach((c) => {
        quickCodes.add(c.length <= 1 ? c : c[0] + c[c.length - 1]);
      });
      return Array.from(quickCodes);
    }
    return Array.from(rawCodes);
  }

  function getPrimaryCodeForChar(ch) {
    const codes = getValidCodesForChar(ch);
    if (codes.length === 0) return "";
    // Prefer matching current buffer if possible
    const match = codes.find((c) => c.startsWith(state.buffer));
    return match || codes[0];
  }

  function formatHintHTML(ch) {
    if (!state.showHints || !ch) return "";
    const entry = state.dict.characters[ch];
    if (!entry) return "";

    const fmt = (c) => {
      const code = state.method === "quick" && c.length > 1 ? c[0] + c[c.length - 1] : c;
      return `${toRadicals(code)} <strong>(${code.toUpperCase()})</strong>`;
    };

    if (state.version === "cj3") return `<span class="hint-badge">三代：${fmt(entry.cj3)}</span>`;
    if (state.version === "cj5") return `<span class="hint-badge">五代：${fmt(entry.cj5)}</span>`;

    const q3 = state.method === "quick" && entry.cj3.length > 1 ? entry.cj3[0] + entry.cj3[entry.cj3.length - 1] : entry.cj3;
    const q5 = state.method === "quick" && entry.cj5.length > 1 ? entry.cj5[0] + entry.cj5[entry.cj5.length - 1] : entry.cj5;
    if (q3 === q5) return `<span class="hint-badge">拆碼：${fmt(entry.cj3)}</span>`;
    return `<span class="hint-badge">三代：${fmt(entry.cj3)}</span><span class="hint-badge">五代：${fmt(entry.cj5)}</span>`;
  }



  function getCurrentTargetChar() {
    if (state.activeTab === "practice") return state.practiceTarget[state.practiceIdx] || "";
    if (state.activeTab === "speed" && state.speedRunning) return state.speedQueue[0] || "";
    if (state.activeTab === "article") {
      const art = state.content.articles[state.articleIdx];
      return art ? art.text[state.articlePos] || "" : "";
    }
    if (state.activeTab === "stats" && state.reviewActive) return state.reviewQueue[state.reviewIdx] || "";
    return "";
  }

  function renderCodeSlots() {
    const box = document.getElementById("codeSlots");
    if (!box) return;
    box.innerHTML = "";

    if (state.activeTab === "keydrill") {
      const slot = document.createElement("div");
      slot.className = "code-slot active";
      if (state.showHints) {
        slot.classList.add("ghost");
        slot.textContent = getDisplayRad(state.drillTargetKey);
      }
      box.appendChild(slot);
      return;
    }

    const targetCh = getCurrentTargetChar();
    const primaryCode = getPrimaryCodeForChar(targetCh);
    const slotCount = Math.max(primaryCode.length || (state.method === "quick" ? 2 : 1), state.buffer.length);

    for (let i = 0; i < slotCount; i++) {
      const slot = document.createElement("div");
      slot.className = "code-slot";
      if (i < state.buffer.length) {
        slot.classList.add("filled");
        slot.textContent = getDisplayRad(state.buffer[i]);
      } else {
        if (i === state.buffer.length) slot.classList.add("active");
        if (state.showHints && primaryCode[i]) {
          slot.classList.add("ghost");
          slot.textContent = getDisplayRad(primaryCode[i]);
        }
      }
      box.appendChild(slot);
    }
  }

  function renderKeyboard() {
    const kb = document.getElementById("virtualKeyboard");
    kb.innerHTML = "";
    KB_ROWS.forEach((row, idx) => {
      const rowEl = document.createElement("div");
      rowEl.className = `kb-row kb-row-${idx + 1}`;
      row.forEach((k) => {
        const btn = document.createElement("button");
        btn.type = "button";
        const cat = state.keyToCat[k] || "特殊";
        btn.className = `kb-key cat-${cat} mode-${state.keyLabel}`;
        btn.dataset.key = k;
        btn.innerHTML = `<span class="kb-cj">${getDisplayRad(k)}</span><span class="kb-en">${k.toUpperCase()}</span>`;
        btn.addEventListener("click", () => handleVirtualKey(k, btn));
        rowEl.appendChild(btn);
      });

      // Traditional Backspace key + Hint toggle key at the end of Row 3 (next to M)
      if (idx === 2) {
        const bsBtn = document.createElement("button");
        bsBtn.type = "button";
        bsBtn.className = "kb-key kb-util-key";
        bsBtn.title = "退格 (Backspace)";
        bsBtn.innerHTML = `<span class="kb-cj">⌫</span><span class="kb-en">DEL</span>`;
        bsBtn.addEventListener("click", () => {
          state.buffer = state.buffer.slice(0, -1);
          renderComposition();
        });
        rowEl.appendChild(bsBtn);

        const hintKeyBtn = document.createElement("button");
        hintKeyBtn.type = "button";
        hintKeyBtn.id = "kbHintToggleBtn";
        hintKeyBtn.className = `kb-key kb-util-key kb-hint-key${state.showHints ? " hint-on" : ""}`;
        hintKeyBtn.title = "顯示／隱藏拆碼提示";
        hintKeyBtn.innerHTML = `<span class="kb-cj">${state.showHints ? "💡" : "🙈"}</span><span class="kb-en">${state.showHints ? "提示開" : "提示關"}</span>`;
        hintKeyBtn.addEventListener("click", () => toggleHints());
        rowEl.appendChild(hintKeyBtn);
      }

      kb.appendChild(rowEl);
    });

    // Traditional Spacebar row
    const spaceRow = document.createElement("div");
    spaceRow.className = "kb-row kb-row-space";
    const spaceBtn = document.createElement("button");
    spaceBtn.type = "button";
    spaceBtn.className = "kb-key kb-space-key";
    spaceBtn.textContent = "空白鍵（確認繼續）";
    spaceBtn.addEventListener("click", () => submitBuffer());
    spaceRow.appendChild(spaceBtn);
    kb.appendChild(spaceRow);

    updateKeyboardGuides();
  }

  function updateKeyboardGuides() {
    const keys = document.querySelectorAll(".kb-key[data-key]");
    keys.forEach((el) => {
      el.classList.remove("guide", "mode-en", "mode-cj", "mode-both");
      el.classList.add(`mode-${state.keyLabel}`);
      const oldBadge = el.querySelector(".kb-order-badge");
      if (oldBadge) oldBadge.remove();
    });

    if (!state.showHints) return;

    // Map key -> order numbers (1, 2, 3...)
    const keyOrders = {};
    if (state.activeTab === "keydrill") {
      keyOrders[state.drillTargetKey] = ["1"];
    } else {
      const targetCh = getCurrentTargetChar();
      const primaryCode = getPrimaryCodeForChar(targetCh);
      if (primaryCode) {
        primaryCode.split("").forEach((chKey, idx) => {
          if (!keyOrders[chKey]) keyOrders[chKey] = [];
          keyOrders[chKey].push(String(idx + 1));
        });
      }
    }

    keys.forEach((el) => {
      const k = el.dataset.key;
      if (keyOrders[k]) {
        el.classList.add("guide");
        const badge = document.createElement("span");
        badge.className = "kb-order-badge";
        badge.textContent = keyOrders[k].join(",");
        el.appendChild(badge);
      }
    });
  }

  function renderComposition() {
    renderCodeSlots();
    updateKeyboardGuides();
  }

  function handleVirtualKey(k, btnEl) {
    if (btnEl) {
      btnEl.classList.add("pressed");
      setTimeout(() => btnEl.classList.remove("pressed"), 110);
    }
    processLetterInput(k);
  }

  function processLetterInput(k) {
    if (state.activeTab === "radicals") return;
    if (state.activeTab === "stats" && !state.reviewActive) return;

    if (state.activeTab === "keydrill") {
      state.drillAttempts++;
      if (k === state.drillTargetKey) {
        state.drillCorrect++;
        state.drillStreak++;
        nextKeyDrill();
      } else {
        state.drillStreak = 0;
        document.getElementById("imeHintBox").innerHTML = `<span class="hint-badge">按了 ${k.toUpperCase()} (${getDisplayRad(k)})，正確是 <strong>${state.drillTargetKey.toUpperCase()} (${getDisplayRad(state.drillTargetKey)})</strong></span>`;
      }
      updateDrillHUD();
      renderCodeSlots();
      return;
    }

    if (state.activeTab === "speed" && !state.speedRunning) {
      startSpeedTest();
    }

    const maxLen = state.method === "quick" ? 2 : 5;
    if (state.buffer.length >= maxLen) {
      showToast(state.method === "quick" ? "速成最多兩碼，請按空白鍵或數字鍵選字" : "倉頡最多五碼，請按空白鍵送出");
      return;
    }

    state.buffer += k;
    renderComposition();
  }

  function submitBuffer() {
    if (!state.buffer) {
      showToast("請先輸入完整字碼");
      return;
    }

    const targetCh = getCurrentTargetChar();
    if (!targetCh) {
      state.buffer = "";
      renderComposition();
      return;
    }

    const validCodes = getValidCodesForChar(targetCh);
    const isCorrect = validCodes.includes(state.buffer);
    state.progress.totalAttempts++;

    if (isCorrect) {
      state.progress.totalTyped++;
    } else {
      state.progress.mistakes[targetCh] = (state.progress.mistakes[targetCh] || 0) + 1;
    }

    state.buffer = "";
    renderComposition();

    if (state.activeTab === "practice") handlePracticeCommit(isCorrect);
    else if (state.activeTab === "speed") handleSpeedCommit(isCorrect);
    else if (state.activeTab === "article") handleArticleCommit(isCorrect);
    else if (state.activeTab === "stats" && state.reviewActive) handleReviewCommit(isCorrect);

    saveState();
    renderStatsOverview();
  }

  // ---------------- 1. Practice Mode ----------------
  function pickPracticeTarget() {
    if (state.practiceScope === "word") {
      const words = state.content.words;
      state.practiceTarget = words[Math.floor(Math.random() * words.length)];
    } else if (state.practiceScope === "diff") {
      state.practiceTarget = DIFF_CHARS[Math.floor(Math.random() * DIFF_CHARS.length)];
    } else {
      const chars = Object.keys(state.dict.characters);
      state.practiceTarget = chars[Math.floor(Math.random() * chars.length)];
    }
    state.practiceIdx = 0;
    renderPracticeUI();
  }

  function renderPracticeUI(errorFlag = false) {
    const row = document.getElementById("practiceWordDisplay");
    row.innerHTML = "";
    state.practiceTarget.split("").forEach((ch, idx) => {
      const tile = document.createElement("div");
      tile.className = "char-tile";
      if (idx < state.practiceIdx) tile.classList.add("done");
      else if (idx === state.practiceIdx) {
        tile.classList.add("current");
        if (errorFlag) tile.classList.add("error");
      }
      tile.textContent = ch;
      row.appendChild(tile);
    });

    const cur = state.practiceTarget[state.practiceIdx];
    const primary = getPrimaryCodeForChar(cur);
    document.getElementById("practiceCodeText").textContent = state.showHints && primary ? toRadicals(primary) : "";
    if (state.activeTab === "practice") {
      document.getElementById("imeHintBox").innerHTML = formatHintHTML(cur);
      renderCodeSlots();
      updateKeyboardGuides();
    }
    document.getElementById("practiceStreak").textContent = state.practiceStreak;
    const acc = state.practiceAttempts ? Math.round((state.practiceCorrect / state.practiceAttempts) * 100) : 100;
    document.getElementById("practiceAcc").textContent = `${acc}%`;
  }

  function handlePracticeCommit(isCorrect) {
    state.practiceAttempts++;
    if (isCorrect) {
      state.practiceCorrect++;
      state.practiceStreak++;
      state.practiceIdx++;
      if (state.practiceIdx >= state.practiceTarget.length) pickPracticeTarget();
      else renderPracticeUI(false);
    } else {
      state.practiceStreak = 0;
      renderPracticeUI(true);
      showToast("字碼有誤，請再試一次");
    }
  }

  // ---------------- 2. Key Drill Mode ----------------
  function nextKeyDrill() {
    const rads = state.dict.radicals.filter((r) => r.key !== "x");
    const picked = rads[Math.floor(Math.random() * rads.length)];
    state.drillTargetKey = picked.key;
    if (state.drillType === "aux" && picked.aux.length > 0) {
      state.drillPromptText = picked.aux[Math.floor(Math.random() * picked.aux.length)];
      document.getElementById("drillCaption").textContent = "請按出此輔助字形所屬的倉頡鍵";
    } else {
      state.drillPromptText = picked.char;
      document.getElementById("drillCaption").textContent = "請按出對應的基本字根鍵";
    }
    document.getElementById("drillTarget").textContent = state.drillPromptText;
    document.getElementById("drillCodeText").textContent = state.showHints ? `${picked.char} (${picked.key.toUpperCase()})` : "";
    if (state.activeTab === "keydrill") {
      document.getElementById("imeHintBox").innerHTML = state.showHints
        ? `<span class="hint-badge">提示：${picked.key.toUpperCase()} (${picked.char})</span>`
        : "";
      renderCodeSlots();
      updateKeyboardGuides();
    }
  }

  function updateDrillHUD() {
    document.getElementById("drillStreak").textContent = state.drillStreak;
    const acc = state.drillAttempts ? Math.round((state.drillCorrect / state.drillAttempts) * 100) : 100;
    document.getElementById("drillAcc").textContent = `${acc}%`;
  }

  // ---------------- 3. Speed Test Mode ----------------
  function prepareSpeedQueue(count = 12) {
    const chars = Object.keys(state.dict.characters);
    state.speedQueue = [];
    for (let i = 0; i < count; i++) {
      state.speedQueue.push(chars[Math.floor(Math.random() * chars.length)]);
    }
  }

  function startSpeedTest() {
    clearInterval(state.speedTimerId);
    state.speedRunning = true;
    state.speedDone = 0;
    state.speedAttempts = 0;
    state.speedStartTime = Date.now();
    state.buffer = "";

    document.getElementById("speedResultCard").classList.add("hidden");
    document.getElementById("speedPromptCard").classList.remove("hidden");

    if (state.speedMode === "time60" || state.speedMode === "time120") {
      state.speedTimeLeft = state.speedMode === "time60" ? 60 : 120;
      state.speedTargetTotal = 0;
      prepareSpeedQueue(10);
      state.speedTimerId = setInterval(() => {
        state.speedTimeLeft--;
        updateSpeedHUD();
        if (state.speedTimeLeft <= 0) finishSpeedTest();
      }, 1000);
    } else {
      state.speedTargetTotal = state.speedMode === "count20" ? 20 : 40;
      prepareSpeedQueue(state.speedTargetTotal);
      state.speedTimerId = setInterval(updateSpeedHUD, 500);
    }
    renderSpeedQueue();
    updateSpeedHUD();
    renderComposition();
  }

  function renderSpeedQueue(errorFlag = false) {
    const box = document.getElementById("speedQueueDisplay");
    box.innerHTML = "";
    state.speedQueue.slice(0, 7).forEach((ch, idx) => {
      const tile = document.createElement("div");
      tile.className = "char-tile";
      if (idx === 0) {
        tile.classList.add("current");
        if (errorFlag) tile.classList.add("error");
      }
      tile.textContent = ch;
      box.appendChild(tile);
    });
    const cur = state.speedQueue[0];
    const primary = getPrimaryCodeForChar(cur);
    document.getElementById("speedCodeText").textContent = state.showHints && primary ? toRadicals(primary) : "";
    if (state.activeTab === "speed") {
      document.getElementById("imeHintBox").innerHTML = formatHintHTML(cur);
      renderCodeSlots();
      updateKeyboardGuides();
    }
  }

  function updateSpeedHUD() {
    const elapsedMin = Math.max((Date.now() - state.speedStartTime) / 60000, 1 / 60);
    const wpm = state.speedRunning ? Math.round(state.speedDone / elapsedMin) : 0;
    const acc = state.speedAttempts ? Math.round((state.speedDone / state.speedAttempts) * 100) : 100;

    document.getElementById("speedTimer").textContent = state.speedTargetTotal > 0
      ? `${state.speedDone}/${state.speedTargetTotal}`
      : `${state.speedTimeLeft}s`;
    document.getElementById("speedWpm").textContent = wpm;
    document.getElementById("speedAcc").textContent = `${acc}%`;
    document.getElementById("speedDone").textContent = state.speedDone;
  }

  function handleSpeedCommit(isCorrect) {
    state.speedAttempts++;
    if (isCorrect) {
      state.speedDone++;
      state.speedQueue.shift();
      if (state.speedTargetTotal > 0) {
        if (state.speedDone >= state.speedTargetTotal) {
          finishSpeedTest();
          return;
        }
      } else {
        const chars = Object.keys(state.dict.characters);
        state.speedQueue.push(chars[Math.floor(Math.random() * chars.length)]);
      }
      renderSpeedQueue(false);
    } else {
      renderSpeedQueue(true);
    }
    updateSpeedHUD();
  }

  function finishSpeedTest() {
    clearInterval(state.speedTimerId);
    state.speedRunning = false;
    const elapsedMin = Math.max((Date.now() - state.speedStartTime) / 60000, 1 / 60);
    const wpm = Math.round(state.speedDone / elapsedMin);
    const acc = state.speedAttempts ? Math.round((state.speedDone / state.speedAttempts) * 100) : 100;

    if (wpm > state.progress.bestWpm) {
      state.progress.bestWpm = wpm;
      saveState();
      renderStatsOverview();
    }

    document.getElementById("speedPromptCard").classList.add("hidden");
    document.getElementById("speedResultCard").classList.remove("hidden");
    document.getElementById("resWpm").textContent = `${wpm} 字/分`;
    document.getElementById("resAcc").textContent = `${acc}%`;
    document.getElementById("resChars").textContent = `${state.speedDone} 字`;
  }

  // ---------------- 4. Article Mode ----------------
  function initArticleSelector() {
    const sel = document.getElementById("articleSelect");
    sel.innerHTML = "";
    state.content.articles.forEach((art, idx) => {
      const opt = document.createElement("option");
      opt.value = idx;
      opt.textContent = art.title;
      sel.appendChild(opt);
    });
    loadArticle(0);
  }

  function loadArticle(idx) {
    state.articleIdx = Number(idx);
    state.articlePos = 0;
    state.articleStartTime = 0;
    state.articleAttempts = 0;
    state.buffer = "";
    renderArticleUI();
    renderComposition();
  }

  function renderArticleUI() {
    const art = state.content.articles[state.articleIdx];
    const box = document.getElementById("articleTextBox");
    box.innerHTML = "";
    art.text.split("").forEach((ch, idx) => {
      const span = document.createElement("span");
      span.className = "art-char";
      if (idx < state.articlePos) span.classList.add("done");
      else if (idx === state.articlePos) span.classList.add("current");
      span.textContent = ch;
      box.appendChild(span);
    });
    const cur = art.text[state.articlePos];
    const primary = getPrimaryCodeForChar(cur);
    document.getElementById("articleCodeText").textContent = state.showHints && primary ? toRadicals(primary) : "";
    if (state.activeTab === "article") {
      document.getElementById("imeHintBox").innerHTML = cur
        ? formatHintHTML(cur)
        : `<span class="hint-badge">文章完成！</span>`;
      renderCodeSlots();
      updateKeyboardGuides();
    }

    const elapsedMin = state.articleStartTime ? Math.max((Date.now() - state.articleStartTime) / 60000, 1 / 60) : 1;
    const wpm = state.articleStartTime ? Math.round(state.articlePos / elapsedMin) : 0;
    const acc = state.articleAttempts ? Math.round((state.articlePos / state.articleAttempts) * 100) : 100;
    document.getElementById("articleWpm").textContent = wpm;
    document.getElementById("articleAcc").textContent = `${acc}%`;
  }

  function handleArticleCommit(isCorrect) {
    if (!state.articleStartTime) state.articleStartTime = Date.now();
    state.articleAttempts++;
    const art = state.content.articles[state.articleIdx];
    if (isCorrect) {
      state.articlePos++;
      if (state.articlePos >= art.text.length) {
        const elapsedMin = Math.max((Date.now() - state.articleStartTime) / 60000, 1 / 60);
        const wpm = Math.round(state.articlePos / elapsedMin);
        if (wpm > state.progress.bestWpm) state.progress.bestWpm = wpm;
        showToast(`完成文章！平均速度 ${wpm} 字/分`);
      }
    } else {
      showToast("打錯字碼，請再試一次");
    }
    renderArticleUI();
  }

  // ---------------- 5. Radical Chart ----------------
  function renderRadicalChart(cat = "all") {
    const grid = document.getElementById("radicalGrid");
    grid.innerHTML = "";
    state.dict.radicals
      .filter((r) => cat === "all" || r.cat === cat)
      .forEach((r) => {
        const card = document.createElement("button");
        card.type = "button";
        card.className = "radical-card";
        card.innerHTML = `
          <div class="rad-top">
            <span class="rad-main">${r.char}</span>
            <span class="rad-key">${r.key}</span>
          </div>
          <div class="rad-cat">${r.cat}類</div>
          <div class="rad-aux">輔助：${r.aux.join("、")}</div>
        `;
        card.addEventListener("click", () => showRadicalExamples(r));
        grid.appendChild(card);
      });
  }

  function showRadicalExamples(rad) {
    const box = document.getElementById("radicalExampleBox");
    const list = document.getElementById("radicalExampleList");
    document.getElementById("radicalExampleTitle").textContent = `「${rad.char} (${rad.key.toUpperCase()})」開首常用字範例`;
    list.innerHTML = "";
    const matches = Object.entries(state.dict.characters)
      .filter(([, codes]) => codes.cj5.startsWith(rad.key) || codes.cj3.startsWith(rad.key))
      .slice(0, 16);

    if (matches.length === 0) {
      list.innerHTML = `<span class="setting-label">暫無收錄範例字</span>`;
    } else {
      matches.forEach(([ch, codes]) => {
        const chip = document.createElement("span");
        chip.className = "example-chip";
        chip.textContent = `${ch} (${codes.cj5.toUpperCase()})`;
        list.appendChild(chip);
      });
    }
    box.classList.remove("hidden");
  }

  // ---------------- 6. Stats & Mistake Review ----------------
  function renderStatsOverview() {
    document.getElementById("statTotalTyped").textContent = state.progress.totalTyped;
    document.getElementById("statBestWpm").textContent = `${state.progress.bestWpm} 字/分`;
    const acc = state.progress.totalAttempts
      ? Math.round((state.progress.totalTyped / state.progress.totalAttempts) * 100)
      : 100;
    document.getElementById("statOverallAcc").textContent = `${acc}%`;

    const entries = Object.entries(state.progress.mistakes).sort((a, b) => b[1] - a[1]);
    document.getElementById("statMistakeCount").textContent = `${entries.length} 字`;

    const list = document.getElementById("mistakeList");
    list.innerHTML = "";
    if (entries.length === 0) {
      list.innerHTML = `<p class="setting-label">目前沒有錯題紀錄，繼續保持！</p>`;
      return;
    }

    entries.slice(0, 24).forEach(([ch, cnt]) => {
      const code = state.dict.characters[ch];
      const card = document.createElement("div");
      card.className = "mistake-card";
      card.innerHTML = `
        <span class="mistake-char">${ch}</span>
        <div class="mistake-info">
          <div>錯 ${cnt} 次</div>
          <div>${code ? code.cj5.toUpperCase() : ""}</div>
        </div>
      `;
      list.appendChild(card);
    });
  }

  function startReviewMode() {
    const entries = Object.entries(state.progress.mistakes).sort((a, b) => b[1] - a[1]);
    if (entries.length === 0) {
      showToast("暫時沒有錯題可供重溫");
      return;
    }
    state.reviewActive = true;
    state.reviewQueue = entries.map(([ch]) => ch);
    state.reviewIdx = 0;
    state.buffer = "";
    document.getElementById("reviewArena").classList.remove("hidden");
    document.getElementById("imeWorkspace").classList.remove("hidden");
    renderReviewUI();
    renderComposition();
  }

  function renderReviewUI(errorFlag = false) {
    const ch = state.reviewQueue[state.reviewIdx];
    const row = document.getElementById("reviewTargetDisplay");
    row.innerHTML = `<div class="char-tile current${errorFlag ? " error" : ""}">${ch}</div>`;
    const primary = getPrimaryCodeForChar(ch);
    document.getElementById("reviewCodeText").textContent = state.showHints && primary ? toRadicals(primary) : "";
    if (state.activeTab === "stats" && state.reviewActive) {
      document.getElementById("imeHintBox").innerHTML = formatHintHTML(ch);
      renderCodeSlots();
      updateKeyboardGuides();
    }
  }

  function handleReviewCommit(isCorrect) {
    const ch = state.reviewQueue[state.reviewIdx];
    if (isCorrect) {
      delete state.progress.mistakes[ch];
      state.reviewIdx++;
      if (state.reviewIdx >= state.reviewQueue.length) {
        state.reviewActive = false;
        document.getElementById("reviewArena").classList.add("hidden");
        document.getElementById("imeWorkspace").classList.add("hidden");
        showToast("所有錯題重溫完畢！");
      } else {
        renderReviewUI(false);
      }
    } else {
      renderReviewUI(true);
      showToast("再試一次！");
    }
  }

  // ---------------- Tab & Setting Bindings ----------------
  function switchTab(tabId) {
    state.activeTab = tabId;
    state.buffer = "";
    document.querySelectorAll(".tab-btn").forEach((b) => b.classList.toggle("active", b.dataset.tab === tabId));
    document.querySelectorAll(".tab-panel").forEach((p) => p.classList.toggle("active", p.id === `tab-${tabId}`));

    const titleEl = document.getElementById("pageTitle");
    if (tabId === "practice") {
      titleEl.textContent = state.method === "quick" ? "速成拆碼練習" : "倉頡拆碼練習";
    } else {
      titleEl.textContent = TAB_TITLES[tabId] || "倉頡練習室";
    }

    const imeWs = document.getElementById("imeWorkspace");
    if (tabId === "radicals" || tabId === "dict" || (tabId === "stats" && !state.reviewActive)) {
      imeWs.classList.add("hidden");
    } else {
      imeWs.classList.remove("hidden");
    }

    if (tabId === "speed" && !state.speedRunning) {
      prepareSpeedQueue(10);
      renderSpeedQueue();
    }
    refreshCurrentHints();
    renderComposition();
  }

  function toggleHints(forceVal) {
    state.showHints = typeof forceVal === "boolean" ? forceVal : !state.showHints;
    syncAllHintCheckboxes();
    saveState();
    refreshCurrentHints();
    renderCodeSlots();
    updateKeyboardGuides();
  }

  function syncAllHintCheckboxes() {
    const mainCb = document.getElementById("hintCheckbox");
    if (mainCb) mainCb.checked = state.showHints;
    document.querySelectorAll(".hint-checkbox-sync").forEach((cb) => {
      cb.checked = state.showHints;
    });
    const kbBtn = document.getElementById("kbHintToggleBtn");
    if (kbBtn) {
      kbBtn.classList.toggle("hint-on", state.showHints);
      kbBtn.innerHTML = `<span class="kb-cj">${state.showHints ? "💡" : "🙈"}</span><span class="kb-en">${state.showHints ? "提示開" : "提示關"}</span>`;
    }
  }


  // ---------------- 7. Dictionary Editor ----------------
  function applyCustomDict() {
    Object.entries(state.customDict).forEach(([ch, codes]) => {
      state.dict.characters[ch] = codes;
    });
    state.deletedChars.forEach((ch) => {
      delete state.dict.characters[ch];
    });
    state.customWords.forEach((w) => {
      if (!state.content.words.includes(w)) state.content.words.unshift(w);
    });
    state.content.words = state.content.words.filter((w) => !state.deletedWords.includes(w));

    state.customArticles.forEach((art) => {
      if (!state.content.articles.some((a) => a.title === art.title)) {
        state.content.articles.unshift(art);
      }
    });
    state.content.articles = state.content.articles.filter((a) => !state.deletedArticles.includes(a.title));
  }

  function findMissingDictChars(text) {
    const missing = [];
    for (const ch of text) {
      if (!state.dict.characters[ch] && !missing.includes(ch)) {
        missing.push(ch);
      }
    }
    return missing;
  }

  function renderWordManageList(query = "") {
    const list = document.getElementById("wordManageList");
    if (!list) return;
    list.innerHTML = "";
    const q = query.trim();
    const words = state.content.words.filter((w) => !q || w.includes(q));
    words.forEach((w) => {
      const item = document.createElement("div");
      item.className = "dict-item";
      item.innerHTML = `
        <div class="dict-item-left">
          <span class="dict-item-ch" style="font-size:1.15rem">${w}</span>
        </div>
        <button type="button" class="dict-del-btn" title="刪除此詞語">✕</button>
      `;
      item.querySelector(".dict-del-btn").addEventListener("click", () => {
        state.content.words = state.content.words.filter((x) => x !== w);
        state.customWords = state.customWords.filter((x) => x !== w);
        if (!state.deletedWords.includes(w)) state.deletedWords.push(w);
        saveState();
        renderWordManageList(document.getElementById("wordSearchInput").value);
        showToast(`已刪除詞語「${w}」`);
      });
      list.appendChild(item);
    });
  }

  function renderArticleManageList() {
    const list = document.getElementById("articleManageList");
    if (!list) return;
    list.innerHTML = "";
    state.content.articles.forEach((art) => {
      const item = document.createElement("div");
      item.className = "dict-item";
      item.innerHTML = `
        <div class="dict-item-left" style="flex-direction:column;align-items:flex-start;gap:2px;">
          <strong style="color:var(--accent);font-size:0.95rem;">${art.title}</strong>
          <span class="dict-item-codes">${art.text.slice(0, 34)}${art.text.length > 34 ? "..." : ""}（${art.text.length}字）</span>
        </div>
        <button type="button" class="dict-del-btn" title="刪除此文章">✕</button>
      `;
      item.querySelector(".dict-del-btn").addEventListener("click", () => {
        if (state.content.articles.length <= 1) {
          showToast("至少需保留一篇文章");
          return;
        }
        state.content.articles = state.content.articles.filter((a) => a.title !== art.title);
        state.customArticles = state.customArticles.filter((a) => a.title !== art.title);
        if (!state.deletedArticles.includes(art.title)) state.deletedArticles.push(art.title);
        saveState();
        initArticleSelector();
        renderArticleManageList();
        showToast(`已刪除「${art.title}」`);
      });
      list.appendChild(item);
    });
  }

  function renderDictList(query = "") {
    const list = document.getElementById("dictList");
    if (!list) return;
    list.innerHTML = "";
    const q = query.trim().toLowerCase();
    const entries = Object.entries(state.dict.characters).filter(([ch, codes]) => {
      if (!q) return true;
      return ch.includes(q) || codes.cj3.includes(q) || codes.cj5.includes(q);
    });

    entries.slice(0, 120).forEach(([ch, codes]) => {
      const item = document.createElement("div");
      item.className = "dict-item";
      const codeText = codes.cj3 === codes.cj5
        ? codes.cj5.toUpperCase()
        : `3:${codes.cj3.toUpperCase()} 5:${codes.cj5.toUpperCase()}`;
      item.innerHTML = `
        <div class="dict-item-left">
          <span class="dict-item-ch">${ch}</span>
          <div class="dict-item-codes">
            <div>${codeText}</div>
            <div>${toRadicals(codes.cj5)}</div>
          </div>
        </div>
        <button type="button" class="dict-del-btn" title="刪除此字">✕</button>
      `;
      item.addEventListener("click", (e) => {
        if (e.target.classList.contains("dict-del-btn")) {
          delete state.dict.characters[ch];
          delete state.customDict[ch];
          if (!state.deletedChars.includes(ch)) state.deletedChars.push(ch);
          saveState();
          renderDictList(document.getElementById("dictSearchInput").value);
          showToast(`已刪除「${ch}」`);
          return;
        }
        document.getElementById("dictCharInput").value = ch;
        document.getElementById("dictCj3Input").value = codes.cj3;
        document.getElementById("dictCj5Input").value = codes.cj5;
      });
      list.appendChild(item);
    });
  }

  function bindDictEditor() {
    document.getElementById("dictSaveBtn").addEventListener("click", () => {
      const ch = document.getElementById("dictCharInput").value.trim();
      const cj3 = document.getElementById("dictCj3Input").value.trim().toLowerCase();
      const cj5Input = document.getElementById("dictCj5Input").value.trim().toLowerCase();
      const cj5 = cj5Input || cj3;

      if (!ch || ch.length !== 1) {
        showToast("請輸入單一個漢字");
        return;
      }
      if (!/^[a-z]{1,5}$/.test(cj3) || !/^[a-z]{1,5}$/.test(cj5)) {
        showToast("字碼須為 1 至 5 個英文字母 (a-z)");
        return;
      }

      const entry = { cj3, cj5 };
      state.dict.characters[ch] = entry;
      state.customDict[ch] = entry;
      state.deletedChars = state.deletedChars.filter((c) => c !== ch);
      saveState();
      renderDictList(document.getElementById("dictSearchInput").value);
      showToast(`已儲存「${ch}」字碼`);
    });

    document.getElementById("dictSearchInput").addEventListener("input", (e) => {
      renderDictList(e.target.value);
    });

    document.getElementById("dictExportBtn").addEventListener("click", () => {
      const blob = new Blob([JSON.stringify(state.dict, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "cangjie_dict.json";
      a.click();
      URL.revokeObjectURL(url);
      showToast("已匯出 cangjie_dict.json");
    });

    document.getElementById("dictImportInput").addEventListener("change", (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(String(reader.result));
          const chars = parsed.characters || parsed;
          if (!chars || typeof chars !== "object") throw new Error("Invalid");
          let count = 0;
          Object.entries(chars).forEach(([ch, val]) => {
            if (ch.length === 1 && val && /^[a-z]{1,5}$/i.test(val.cj3 || "") && /^[a-z]{1,5}$/i.test(val.cj5 || val.cj3 || "")) {
              const entry = { cj3: val.cj3.toLowerCase(), cj5: (val.cj5 || val.cj3).toLowerCase() };
              state.dict.characters[ch] = entry;
              state.customDict[ch] = entry;
              count++;
            }
          });
          saveState();
          renderDictList(document.getElementById("dictSearchInput").value);
          showToast(`成功匯入 ${count} 個字碼`);
        } catch (_) {
          showToast("JSON 格式不正確，請檢查檔案");
        }
      };
      reader.readAsText(file);
      e.target.value = "";
    });

    // Sub-tabs inside 字庫編輯
    document.querySelectorAll("#dictSubTabGroup .seg-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const sub = btn.dataset.dicttab;
        document.querySelectorAll("#dictSubTabGroup .seg-btn").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        document.querySelectorAll(".dict-subpanel").forEach((p) => p.classList.remove("active"));
        document.getElementById(`dictSub-${sub}`).classList.add("active");
      });
    });

    // Add word
    document.getElementById("wordAddBtn").addEventListener("click", () => {
      const raw = document.getElementById("wordAddInput").value.replace(/[^一-鿿]/g, "");
      if (raw.length < 1) {
        showToast("請輸入中文詞語");
        return;
      }
      const missing = findMissingDictChars(raw);
      if (missing.length > 0) {
        showToast(`「${missing.join("、")}」尚未收錄字碼，請先於單字字碼新增`);
        return;
      }
      if (!state.content.words.includes(raw)) state.content.words.unshift(raw);
      if (!state.customWords.includes(raw)) state.customWords.unshift(raw);
      state.deletedWords = state.deletedWords.filter((w) => w !== raw);
      saveState();
      document.getElementById("wordAddInput").value = "";
      renderWordManageList(document.getElementById("wordSearchInput").value);
      showToast(`已新增詞語「${raw}」`);
    });

    document.getElementById("wordSearchInput").addEventListener("input", (e) => {
      renderWordManageList(e.target.value);
    });

    // Add article / sentence
    document.getElementById("artAddBtn").addEventListener("click", () => {
      const title = document.getElementById("artTitleInput").value.trim() || `自訂句子 ${state.content.articles.length + 1}`;
      const text = document.getElementById("artTextInput").value.replace(/[^一-鿿]/g, "");
      if (text.length < 2) {
        showToast("請輸入至少兩個中文字");
        return;
      }
      const missing = findMissingDictChars(text);
      if (missing.length > 0) {
        showToast(`「${missing.slice(0, 5).join("、")}」尚未收錄字碼，請先於單字字碼新增`);
        return;
      }
      const art = { title, text };
      state.content.articles = state.content.articles.filter((a) => a.title !== title);
      state.content.articles.unshift(art);
      state.customArticles = state.customArticles.filter((a) => a.title !== title);
      state.customArticles.unshift(art);
      state.deletedArticles = state.deletedArticles.filter((t) => t !== title);
      saveState();
      document.getElementById("artTitleInput").value = "";
      document.getElementById("artTextInput").value = "";
      initArticleSelector();
      renderArticleManageList();
      showToast(`已新增「${title}」`);
    });

    // Export / Import practice_content.json
    document.getElementById("contentExportBtn").addEventListener("click", () => {
      const blob = new Blob([JSON.stringify(state.content, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "practice_content.json";
      a.click();
      URL.revokeObjectURL(url);
      showToast("已匯出 practice_content.json");
    });

    document.getElementById("contentImportInput").addEventListener("change", (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(String(reader.result));
          if (Array.isArray(parsed.words)) {
            parsed.words.forEach((w) => {
              if (typeof w === "string" && w.trim()) {
                if (!state.content.words.includes(w)) state.content.words.unshift(w);
                if (!state.customWords.includes(w)) state.customWords.unshift(w);
              }
            });
          }
          if (Array.isArray(parsed.articles)) {
            parsed.articles.forEach((a) => {
              if (a && a.title && a.text) {
                state.content.articles = state.content.articles.filter((x) => x.title !== a.title);
                state.content.articles.unshift(a);
                state.customArticles = state.customArticles.filter((x) => x.title !== a.title);
                state.customArticles.unshift(a);
              }
            });
          }
          saveState();
          initArticleSelector();
          renderWordManageList();
          renderArticleManageList();
          showToast("已匯入詞語與文章內容");
        } catch (_) {
          showToast("JSON 格式不正確，請檢查檔案");
        }
      };
      reader.readAsText(file);
      e.target.value = "";
    });
  }

  function bindControls() {
    const themeSel = document.getElementById("themeSelect");
    themeSel.value = state.theme;
    document.documentElement.setAttribute("data-theme", state.theme);
    themeSel.addEventListener("change", (e) => {
      state.theme = e.target.value;
      document.documentElement.setAttribute("data-theme", state.theme);
      saveState();
    });

    document.querySelectorAll("#methodGroup .seg-btn").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.method === state.method);
      btn.addEventListener("click", () => {
        state.method = btn.dataset.method;
        state.buffer = "";
        document.querySelectorAll("#methodGroup .seg-btn").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        if (state.activeTab === "practice") {
          document.getElementById("pageTitle").textContent = state.method === "quick" ? "速成拆碼練習" : "倉頡拆碼練習";
        }
        saveState();
        refreshCurrentHints();
        renderComposition();
      });
    });

    document.querySelectorAll("#versionGroup .seg-btn").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.version === state.version);
      btn.addEventListener("click", () => {
        state.version = btn.dataset.version;
        state.buffer = "";
        document.querySelectorAll("#versionGroup .seg-btn").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        saveState();
        refreshCurrentHints();
        renderComposition();
      });
    });

    document.querySelectorAll("#keyLabelGroup .seg-btn").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.keylabel === state.keyLabel);
      btn.addEventListener("click", () => {
        state.keyLabel = btn.dataset.keylabel;
        document.querySelectorAll("#keyLabelGroup .seg-btn").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        saveState();
        updateKeyboardGuides();
      });
    });

    syncAllHintCheckboxes();
    const onHintToggle = (e) => toggleHints(e.target.checked);
    document.getElementById("hintCheckbox").addEventListener("change", onHintToggle);
    document.querySelectorAll(".hint-checkbox-sync").forEach((cb) => cb.addEventListener("change", onHintToggle));

    document.querySelectorAll(".tab-btn").forEach((btn) => {
      btn.addEventListener("click", () => switchTab(btn.dataset.tab));
    });

    document.querySelectorAll("#practiceScopeGroup .seg-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.practiceScope = btn.dataset.scope;
        document.querySelectorAll("#practiceScopeGroup .seg-btn").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        pickPracticeTarget();
      });
    });
    document.getElementById("practiceSkipBtn").addEventListener("click", () => {
      state.buffer = "";
      pickPracticeTarget();
      renderComposition();
    });

    document.querySelectorAll("#drillTypeGroup .seg-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.drillType = btn.dataset.drill;
        document.querySelectorAll("#drillTypeGroup .seg-btn").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        nextKeyDrill();
      });
    });

    document.querySelectorAll("#speedModeGroup .seg-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.speedMode = btn.dataset.speed;
        document.querySelectorAll("#speedModeGroup .seg-btn").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        startSpeedTest();
      });
    });
    document.getElementById("speedStartBtn").addEventListener("click", startSpeedTest);
    document.getElementById("speedAgainBtn").addEventListener("click", startSpeedTest);

    document.getElementById("articleSelect").addEventListener("change", (e) => loadArticle(e.target.value));
    document.getElementById("articleResetBtn").addEventListener("click", () => loadArticle(state.articleIdx));

    document.querySelectorAll("#radicalCatGroup .seg-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll("#radicalCatGroup .seg-btn").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        renderRadicalChart(btn.dataset.cat);
      });
    });
    document.getElementById("closeExampleBtn").addEventListener("click", () => {
      document.getElementById("radicalExampleBox").classList.add("hidden");
    });

    document.getElementById("startReviewBtn").addEventListener("click", startReviewMode);
    document.getElementById("exitReviewBtn").addEventListener("click", () => {
      state.reviewActive = false;
      document.getElementById("reviewArena").classList.add("hidden");
      document.getElementById("imeWorkspace").classList.add("hidden");
    });

    const modal = document.getElementById("resetModal");
    document.getElementById("openResetModalBtn").addEventListener("click", () => modal.classList.remove("hidden"));
    document.getElementById("cancelResetBtn").addEventListener("click", () => modal.classList.add("hidden"));
    document.getElementById("confirmResetBtn").addEventListener("click", () => {
      state.progress = { totalTyped: 0, totalAttempts: 0, bestWpm: 0, mistakes: {} };
      saveState();
      renderStatsOverview();
      modal.classList.add("hidden");
      showToast("已重置所有學習進度");
    });

    window.addEventListener("keydown", (e) => {
      if (["ArrowUp", "ArrowDown", "PageUp", "PageDown"].includes(e.key)) {
        e.preventDefault();
        return;
      }
      if (e.target.tagName === "SELECT" || e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA") return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      const k = e.key.toLowerCase();
      if (/^[a-z]$/.test(k)) {
        e.preventDefault();
        const btn = document.querySelector(`.kb-key[data-key="${k}"]`);
        handleVirtualKey(k, btn);
      } else if (e.key === "Backspace") {
        e.preventDefault();
        state.buffer = state.buffer.slice(0, -1);
        renderComposition();
      } else if (e.key === "Escape") {
        e.preventDefault();
        state.buffer = "";
        renderComposition();
      } else if (e.key === "Tab" || e.key === "Enter") {
        e.preventDefault();
        if (state.buffer.length === 0 && e.key === "Tab") {
          toggleHints();
        } else {
          submitBuffer();
        }
      }
    });
  }

  function refreshCurrentHints() {
    const hintBox = document.getElementById("imeHintBox");
    if (state.activeTab === "practice") renderPracticeUI();
    else if (state.activeTab === "keydrill") {
      const rad = state.dict.radicals.find((r) => r.key === state.drillTargetKey);
      document.getElementById("drillCodeText").textContent = state.showHints && rad ? `${rad.char} (${rad.key.toUpperCase()})` : "";
      hintBox.innerHTML = state.showHints && rad
        ? `<span class="hint-badge">提示：${rad.key.toUpperCase()} (${rad.char})</span>`
        : "";
    } else if (state.activeTab === "speed") renderSpeedQueue();
    else if (state.activeTab === "article") renderArticleUI();
    else if (state.activeTab === "stats" && state.reviewActive) renderReviewUI();
    else hintBox.innerHTML = "";
  }

  async function init() {
    loadSavedState();

    if (window.__EMBEDDED_DATA__) {
      state.dict = window.__EMBEDDED_DATA__.dict;
      state.content = window.__EMBEDDED_DATA__.content;
    } else {
      const [dictRes, contentRes] = await Promise.all([
        fetch("data/cangjie_dict.json"),
        fetch("data/practice_content.json")
      ]);
      state.dict = await dictRes.json();
      state.content = await contentRes.json();
    }

    state.dict.radicals.forEach((r) => {
      state.keyToRad[r.key] = r.char;
      state.keyToCat[r.key] = r.cat;
    });

    applyCustomDict();
    bindControls();
    bindDictEditor();
    renderKeyboard();
    pickPracticeTarget();
    nextKeyDrill();
    initArticleSelector();
    renderRadicalChart("all");
    renderStatsOverview();
    renderDictList();
    renderWordManageList();
    renderArticleManageList();
    renderComposition();
  }

  window.addEventListener("DOMContentLoaded", init);
})();
