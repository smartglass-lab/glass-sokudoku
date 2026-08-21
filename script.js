(function () {
  'use strict';

  // ==================== CONFIG ====================
  var CONFIG = {
    storageKey: 'mdg_glass_sokudoku',
    cpmMin: 200,
    cpmMax: 1600,
    cpmStep: 100,
    chunkLevels: [
      { key: 'short', label: 'みじかめ', len: 4 },
      { key: 'normal', label: 'ふつう', len: 7 },
      { key: 'long', label: 'ながめ', len: 10 },
    ],
    minChunkMs: 110,
    pausePunct: 1.9,  // 。！？ で長めに止める
    pauseComma: 1.4,  // 、 で少し止める
  };

  // 青空文庫のパブリックドメイン作品より冒頭を抜粋
  var TEXTS = [
    {
      id: 'melos',
      title: '走れメロス',
      author: '太宰治',
      body: 'メロスは激怒した。必ず、かの邪智暴虐の王を除かなければならぬと決意した。メロスには政治がわからぬ。メロスは、村の牧人である。笛を吹き、羊と遊んで暮して来た。けれども邪悪に対しては、人一倍に敏感であった。きょう未明メロスは村を出発し、野を越え山越え、十里はなれた此のシラクスの市にやって来た。メロスには父も、母も無い。女房も無い。十六の、内気な妹と二人暮しだ。',
    },
    {
      id: 'neko',
      title: '吾輩は猫である',
      author: '夏目漱石',
      body: '吾輩は猫である。名前はまだ無い。どこで生れたかとんと見当がつかぬ。何でも薄暗いじめじめした所でニャーニャー泣いていた事だけは記憶している。吾輩はここで始めて人間というものを見た。しかもあとで聞くとそれは書生という人間中で一番獰悪な種族であったそうだ。この書生というのは時々我々を捕えて煮て食うという話である。',
    },
    {
      id: 'rashomon',
      title: '羅生門',
      author: '芥川龍之介',
      body: 'ある日の暮方の事である。一人の下人が、羅生門の下で雨やみを待っていた。広い門の下には、この男のほかに誰もいない。ただ、所々丹塗の剥げた、大きな円柱に、蟋蟀が一匹とまっている。羅生門が、朱雀大路にある以上は、この男のほかにも、雨やみをする市女笠や揉烏帽子が、もう二三人はありそうなものである。それが、この男のほかには誰もいない。',
    },
    {
      id: 'ameni',
      title: '雨ニモマケズ',
      author: '宮沢賢治',
      body: '雨ニモマケズ 風ニモマケズ 雪ニモ夏ノ暑サニモマケヌ 丈夫ナカラダヲモチ 慾ハナク 決シテ瞋ラズ イツモシヅカニワラッテヰル 一日ニ玄米四合ト 味噌ト少シノ野菜ヲタベ アラユルコトヲ ジブンヲカンジョウニ入レズニ ヨクミキキシワカリ ソシテワスレズ 野原ノ松ノ林ノ蔭ノ 小サナ萱ブキノ小屋ニヰテ 東ニ病気ノコドモアレバ 行ッテ看病シテヤリ 西ニツカレタ母アレバ 行ッテソノ稲ノ束ヲ負ヒ',
    },
    {
      id: 'gakumon',
      title: '学問のすゝめ',
      author: '福澤諭吉',
      body: '「天は人の上に人を造らず人の下に人を造らず」と言えり。されば天より人を生ずるには、万人は万人みな同じ位にして、生れながら貴賤上下の差別なく、万物の霊たる身と心との働きをもって天地の間にあるよろずの物を資り、もって衣食住の用を達し、自由自在、互いに人の妨げをなさずしておのおの安楽にこの世を渡らしめ給うの趣意なり。',
    },
  ];

  // ==================== STATE ====================
  var state = {
    currentScreen: 'home',
    screenHistory: [],
    settings: { chunkKey: 'normal', orp: true, cpm: 600 },
    records: { best: {}, totalReads: 0 },
    reading: null, // {text, chunks, idx, paused, activeMs, activeStart, finished}
  };

  var screens = {};
  var chunkTimer = null;

  function $(id) { return document.getElementById(id); }

  function collectScreens() {
    document.querySelectorAll('.screen').forEach(function (s) {
      if (s.id) screens[s.id] = s;
    });
  }

  // ==================== UTIL ====================
  function toZen(n) {
    return String(n).replace(/\d/g, function (d) {
      return String.fromCharCode(d.charCodeAt(0) + 0xFEE0);
    });
  }

  function fmtClock(ms) {
    var sec = Math.round(ms / 1000);
    return Math.floor(sec / 60) + ':' + ('0' + (sec % 60)).slice(-2);
  }

  function chunkLevel() {
    for (var i = 0; i < CONFIG.chunkLevels.length; i++) {
      if (CONFIG.chunkLevels[i].key === state.settings.chunkKey) return CONFIG.chunkLevels[i];
    }
    return CONFIG.chunkLevels[1];
  }

  // ==================== NAVIGATION ====================
  function navigateTo(screenId, options) {
    options = options || {};
    if (state.currentScreen === 'reading' && screenId !== 'reading') stopReading();
    if (options.addToHistory !== false && state.currentScreen) {
      state.screenHistory.push(state.currentScreen);
    }
    Object.keys(screens).forEach(function (id) { screens[id].classList.add('hidden'); });
    var next = screens[screenId];
    if (!next) return;
    next.classList.remove('hidden');
    state.currentScreen = screenId;
    onScreenEnter(screenId);
    focusFirst(next);
  }

  function goHome() {
    state.screenHistory = [];
    navigateTo('home', { addToHistory: false });
  }

  function navigateBack() {
    if (state.currentScreen === 'reading') { goHome(); return; }
    if (state.screenHistory.length > 0) {
      navigateTo(state.screenHistory.pop(), { addToHistory: false });
    }
  }

  // ==================== FOCUS ====================
  function focusFirst(container) {
    var el = container.querySelector('.focusable:not([disabled])');
    if (el && el.offsetParent !== null) el.focus();
  }

  function visibleFocusables(container) {
    return Array.from(container.querySelectorAll('.focusable:not([disabled])'))
      .filter(function (el) { return el.offsetParent !== null; });
  }

  function moveFocus(direction) {
    var container = screens[state.currentScreen];
    if (!container) return;
    // 一時停止中はオーバーレイ内だけを回る
    if (state.currentScreen === 'reading' && state.reading && state.reading.paused) {
      container = $('pause-overlay');
    }
    var focusables = visibleFocusables(container);
    if (focusables.length === 0) return;
    var idx = focusables.indexOf(document.activeElement);
    if (idx === -1) { focusables[0].focus(); return; }
    var nextIdx;
    if (direction === 'up' || direction === 'left') {
      nextIdx = idx > 0 ? idx - 1 : focusables.length - 1;
    } else {
      nextIdx = idx < focusables.length - 1 ? idx + 1 : 0;
    }
    focusables[nextIdx].focus();
    focusables[nextIdx].scrollIntoView({ block: 'nearest' });
  }

  // ==================== STORAGE ====================
  function loadData() {
    try {
      var saved = JSON.parse(localStorage.getItem(CONFIG.storageKey) || '{}');
      if (saved.settings) Object.assign(state.settings, saved.settings);
      if (saved.records) {
        state.records.totalReads = saved.records.totalReads || 0;
        state.records.best = saved.records.best || {};
      }
    } catch (e) { /* 壊れた保存データは無視して初期値で続行 */ }
  }

  function saveData() {
    try {
      localStorage.setItem(CONFIG.storageKey, JSON.stringify({
        settings: state.settings,
        records: state.records,
      }));
    } catch (e) { /* private mode 等では保存できなくてもアプリは動かす */ }
  }

  // ==================== CHUNKING ====================
  function segmentText(body) {
    if (typeof Intl !== 'undefined' && Intl.Segmenter) {
      try {
        var seg = new Intl.Segmenter('ja', { granularity: 'word' });
        return Array.from(seg.segment(body), function (s) { return s.segment; });
      } catch (e) { /* fall through */ }
    }
    return Array.from(body);
  }

  function buildChunks(body, targetLen) {
    var segs = segmentText(body);
    var chunks = [];
    var cur = '';
    for (var i = 0; i < segs.length; i++) {
      var s = segs[i];
      if (/^\s+$/.test(s)) { // 空白＝分かち書きの区切り（雨ニモマケズ等）
        if (cur) { chunks.push(cur); cur = ''; }
        continue;
      }
      if (cur && (cur.length + s.length) > targetLen) {
        chunks.push(cur);
        cur = '';
      }
      cur += s;
      if (/[。！？]$/.test(cur)) { chunks.push(cur); cur = ''; }
    }
    if (cur) chunks.push(cur);
    return chunks;
  }

  function chunkDuration(chunk, cpm) {
    var ms = 60000 * chunk.length / cpm;
    if (/[。！？]$/.test(chunk)) ms *= CONFIG.pausePunct;
    else if (/[、]$/.test(chunk)) ms *= CONFIG.pauseComma;
    return Math.max(CONFIG.minChunkMs, ms);
  }

  // ==================== READING ====================
  function startReading(textId) {
    var text = null;
    for (var i = 0; i < TEXTS.length; i++) if (TEXTS[i].id === textId) text = TEXTS[i];
    if (!text) return;
    state.reading = {
      text: text,
      chunks: buildChunks(text.body, chunkLevel().len),
      charCount: text.body.replace(/\s+/g, '').length,
      idx: -1,
      paused: false,
      activeMs: 0,
      activeStart: 0,
      finished: false,
    };
    $('reading-title').textContent = text.title + ' — ' + text.author;
    $('pause-overlay').classList.add('hidden');
    updateSpeedMeta();
    renderProgress();
    navigateTo('reading', { addToHistory: false });
    state.reading.activeStart = performance.now();
    scheduleNext(600); // ちょっと間を置いてから開始
  }

  function scheduleNext(delayMs) {
    clearTimeout(chunkTimer);
    chunkTimer = setTimeout(showNextChunk, delayMs);
  }

  function showNextChunk() {
    var r = state.reading;
    if (!r || r.paused) return;
    r.idx += 1;
    if (r.idx >= r.chunks.length) { finishReading(); return; }
    renderChunk(r.chunks[r.idx]);
    renderProgress();
    scheduleNext(chunkDuration(r.chunks[r.idx], state.settings.cpm));
  }

  function renderChunk(chunk) {
    var el = $('rsvp-word');
    el.classList.toggle('long', chunk.length > 9);
    if (!state.settings.orp || chunk.length < 2) {
      el.textContent = chunk;
      return;
    }
    var mid = Math.floor((chunk.length - 1) / 2);
    el.innerHTML = '';
    var before = document.createTextNode(chunk.slice(0, mid));
    var orp = document.createElement('span');
    orp.className = 'orp';
    orp.textContent = chunk.charAt(mid);
    var after = document.createTextNode(chunk.slice(mid + 1));
    el.appendChild(before); el.appendChild(orp); el.appendChild(after);
  }

  function renderProgress() {
    var r = state.reading;
    var pct = r && r.chunks.length ? Math.max(0, (r.idx + 1) / r.chunks.length * 100) : 0;
    $('progress-fill').style.width = pct + '%';
  }

  function updateSpeedMeta() {
    $('speed-meta').textContent = toZen(state.settings.cpm) + '字/分';
  }

  function adjustSpeed(delta) {
    var cpm = state.settings.cpm + delta;
    cpm = Math.max(CONFIG.cpmMin, Math.min(CONFIG.cpmMax, cpm));
    if (cpm === state.settings.cpm) return;
    state.settings.cpm = cpm;
    saveData();
    updateSpeedMeta();
  }

  function togglePause() {
    var r = state.reading;
    if (!r || r.finished) return;
    if (r.paused) {
      r.paused = false;
      $('pause-overlay').classList.add('hidden');
      $('rsvp-stage').focus();
      r.activeStart = performance.now();
      scheduleNext(350);
    } else {
      r.paused = true;
      clearTimeout(chunkTimer);
      r.activeMs += performance.now() - r.activeStart;
      $('pause-overlay').classList.remove('hidden');
      focusFirst($('pause-overlay'));
    }
  }

  function stopReading() {
    clearTimeout(chunkTimer);
    chunkTimer = null;
    if (state.reading && !state.reading.paused && !state.reading.finished) {
      state.reading.activeMs += performance.now() - state.reading.activeStart;
    }
  }

  function finishReading() {
    var r = state.reading;
    r.finished = true;
    clearTimeout(chunkTimer);
    r.activeMs += performance.now() - r.activeStart;

    var minutes = Math.max(r.activeMs, 1000) / 60000;
    var avgCpm = Math.round(r.charCount / minutes);
    var prevBest = state.records.best[r.text.id] || 0;
    var isBest = avgCpm > prevBest;
    if (isBest) state.records.best[r.text.id] = avgCpm;
    state.records.totalReads += 1;
    saveData();

    $('result-title').textContent = r.text.title;
    $('result-speed').textContent = toZen(avgCpm);
    $('result-best').textContent = isBest
      ? '🎉 この作品のベスト更新！'
      : 'ベスト: ' + toZen(prevBest) + '字/分';
    $('result-chars').textContent = toZen(r.charCount) + '字';
    $('result-time').textContent = fmtClock(r.activeMs);
    $('result-count').textContent = toZen(state.records.totalReads) + '回';

    state.screenHistory = [];
    navigateTo('result', { addToHistory: false });
  }

  // ==================== RENDER: HOME / SETTINGS ====================
  function renderHome() {
    $('home-meta').textContent = state.records.totalReads > 0
      ? '累計 ' + toZen(state.records.totalReads) + '回読了'
      : 'RSVP速読';
    var list = $('text-list');
    list.innerHTML = '';
    TEXTS.forEach(function (t) {
      var btn = document.createElement('button');
      btn.className = 'text-item focusable';
      btn.dataset.action = 'read';
      btn.dataset.textId = t.id;
      var best = state.records.best[t.id];
      btn.innerHTML =
        '<span class="ti-main"><span class="ti-title"></span><div class="ti-sub"></div></span>' +
        '<span class="ti-best"></span>';
      btn.querySelector('.ti-title').textContent = t.title;
      btn.querySelector('.ti-sub').textContent = t.author + '・' + t.body.replace(/\s+/g, '').length + '字';
      btn.querySelector('.ti-best').textContent = best ? 'ベスト ' + toZen(best) + '字/分' : 'みどく';
      list.appendChild(btn);
    });
  }

  function renderSettings() {
    $('val-chunk').textContent = chunkLevel().label;
    $('val-orp').textContent = state.settings.orp ? 'ON' : 'OFF';
  }

  function stepChunk(dir) {
    var keys = CONFIG.chunkLevels.map(function (l) { return l.key; });
    var idx = keys.indexOf(state.settings.chunkKey);
    idx = Math.max(0, Math.min(keys.length - 1, idx + dir));
    state.settings.chunkKey = keys[idx];
    saveData();
    renderSettings();
  }

  // ==================== ACTIONS ====================
  function handleAction(action, element) {
    switch (action) {
      case 'read':
        startReading(element.dataset.textId);
        break;
      case 'pause':
        togglePause();
        break;
      case 'resume':
        togglePause();
        break;
      case 'restart':
        startReading(state.reading ? state.reading.text.id : TEXTS[0].id);
        break;
      case 'quit':
        goHome();
        break;
      case 'settings':
        navigateTo('settings');
        break;
      case 'go-home':
        goHome();
        break;
      case 'chunk-down': stepChunk(-1); break;
      case 'chunk-up': stepChunk(+1); break;
      case 'toggle-orp':
        state.settings.orp = !state.settings.orp;
        saveData();
        renderSettings();
        break;
      case 'back':
        navigateBack();
        break;
    }
  }

  function onScreenEnter(screenId) {
    if (screenId === 'home') renderHome();
    if (screenId === 'settings') renderSettings();
  }

  // ==================== EVENTS ====================
  function setupEvents() {
    document.addEventListener('click', function (e) {
      var el = e.target.closest('[data-action]');
      if (el) handleAction(el.dataset.action, el);
    });

    document.addEventListener('keydown', function (e) {
      var readingActive = state.currentScreen === 'reading' &&
        state.reading && !state.reading.paused && !state.reading.finished;
      switch (e.key) {
        case 'ArrowUp':
          moveFocus('up');
          e.preventDefault();
          break;
        case 'ArrowDown':
          moveFocus('down');
          e.preventDefault();
          break;
        case 'ArrowLeft':
          if (readingActive) adjustSpeed(-CONFIG.cpmStep);
          else moveFocus('left');
          e.preventDefault();
          break;
        case 'ArrowRight':
          if (readingActive) adjustSpeed(+CONFIG.cpmStep);
          else moveFocus('right');
          e.preventDefault();
          break;
        case 'Enter':
          if (document.activeElement && document.activeElement.classList.contains('focusable')) {
            document.activeElement.click();
          } else if (readingActive) {
            togglePause();
          }
          e.preventDefault();
          break;
        case 'Escape':
          // PC確認用の補助のみ（グラスに戻るジェスチャーはない）
          navigateBack();
          e.preventDefault();
          break;
      }
    });
  }

  // ==================== INIT ====================
  function init() {
    collectScreens();
    setupEvents();
    loadData();
    setTimeout(function () { navigateTo('home', { addToHistory: false }); }, 50);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
