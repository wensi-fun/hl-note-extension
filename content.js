/* 划线随手记 - 页面内容脚本 */
(function () {
  'use strict';

  const NOTES_KEY = 'hlNotesData';
  const COLOR = { yellow: '#fff2a8', green: '#c9ecd0' };
  let chosenColor = 'yellow';          // 当前笔触颜色
  let bar = null, noteBox = null;      // 浮层元素
  let pendingRange = null;             // 当前划选的 Range
  let pendingQuote = '';
  let regionActive = false;

  /* ---------- 数据 ---------- */
  function loadAll(cb) {
    chrome.storage.local.get(NOTES_KEY, function (res) { cb(res[NOTES_KEY] || {}); });
  }
  function saveItem(item, cb) {
    loadAll(function (all) {
      const url = location.href;
      if (!all[url]) all[url] = { url: url, title: document.title || url, items: [], updatedAt: Date.now() };
      all[url].title = document.title || all[url].title;
      all[url].items = all[url].items || [];
      all[url].items.push(item);
      all[url].updatedAt = Date.now();
      const obj = {}; obj[NOTES_KEY] = all;
      chrome.storage.local.set(obj, function () { cb && cb(all[url].items.length); });
    });
  }
  function readSettings(cb) {
    chrome.storage.local.get('hlSettings', function (res) { cb(res.hlSettings || {}); });
  }
  function syncFolder(url, items) {
    readSettings(function (s) {
      if (!s.folderEnabled) return;
      const lines = buildMarkdown(url, items);
      chrome.runtime.sendMessage({
        type: 'SYNC_FOLDER',
        payload: { fileName: hostName(url) + '-笔记', content: lines }
      }, function () {});
    });
  }
  function hostName(url) {
    try { return new URL(url).hostname.replace(/^www\./, '').replace(/[\\/:*?"<>|]/g, '_'); }
    catch (e) { return 'note'; }
  }
  function buildMarkdown(url, items) {
    const lines = ['# ' + (document.title || '网页笔记'), '', '> 来源：' + url, ''];
    (items || []).forEach(function (it, i) {
      lines.push('## ' + (i + 1) + '. ' + (it.type === 'text' ? '划线' : it.type === 'image' ? '图片' : it.type === 'quick' ? '速记' : '框选'));
      if (it.quote) { lines.push(''); lines.push('**原文：** ' + it.quote); }
      if (it.image) { lines.push(''); lines.push('![截图](data:image/png;base64,' + it.image + ')'); }
      lines.push('');
      lines.push(it.note || '（无笔记）');
      lines.push('');
    });
    return lines.join('\n');
  }

  /* ---------- 浮层工具 ---------- */
  function ensureCss() {
    if (document.getElementById('hl-injected-css')) return;
    const link = document.createElement('link');
    link.id = 'hl-injected-css';
    link.rel = 'stylesheet';
    link.href = chrome.runtime.getURL('content.css');
    (document.head || document.documentElement).appendChild(link);
  }

  function removeLayers() {
    if (bar) { bar.remove(); bar = null; }
    if (noteBox) { noteBox.remove(); noteBox = null; }
  }

  function makeBar(x, y) {
    removeLayers();
    ensureCss();
    bar = document.createElement('div');
    bar.className = 'hl-bar';
    bar.innerHTML =
      '<button class="hl-swatch yellow" title="浅黄色笔触"></button>' +
      '<button class="hl-swatch green" title="浅绿色笔触"></button>' +
      '<span class="hl-sep"></span>' +
      '<button data-act="note">写笔记</button>' +
      '<button data-act="close">✕</button>';
    bar.style.left = Math.min(x, window.innerWidth - 210) + 'px';
    bar.style.top = Math.max(6, y - 44) + 'px';
    document.body.appendChild(bar);

    function setColor(c) {
      chosenColor = c;
      bar.querySelectorAll('.hl-swatch').forEach(function (b) { b.classList.remove('active'); });
      bar.querySelector('.hl-swatch.' + c).classList.add('active');
    }
    setColor(chosenColor);
    bar.querySelector('.hl-swatch.yellow').onclick = function () { setColor('yellow'); };
    bar.querySelector('.hl-swatch.green').onclick = function () { setColor('green'); };
    bar.querySelector('[data-act="note"]').onclick = function () { openNoteBox(); };
    bar.querySelector('[data-act="close"]').onclick = function () { removeLayers(); };
  }

  function openNoteBox() {
    if (!pendingRange) return;
    removeLayers();
    ensureCss();
    const rect = pendingRange.getBoundingClientRect();
    noteBox = document.createElement('div');
    noteBox.className = 'hl-note';
    noteBox.style.left = Math.min(Math.max(8, rect.left), window.innerWidth - 350) + 'px';
    noteBox.style.top = Math.min(rect.bottom + 8, window.innerHeight - 190) + 'px';
    noteBox.innerHTML =
      '<div class="hl-quote">' + escapeText(shorten(pendingQuote, 200)) + '</div>' +
      '<textarea placeholder="写下你的笔记，支持 Markdown；Ctrl+S 保存"></textarea>' +
      '<div class="hl-actions">' +
      '<span class="hl-tip">Ctrl+S 保存</span>' +
      '<div class="right"><button class="hl-cancel">取消</button><button class="hl-ok">✓ 保存</button></div>' +
      '</div>';
    document.body.appendChild(noteBox);
    const ta = noteBox.querySelector('textarea');
    ta.focus();
    noteBox.querySelector('.hl-cancel').onclick = function () { removeLayers(); };
    noteBox.querySelector('.hl-ok').onclick = function () { commitText(); };
    ta.addEventListener('keydown', function (e) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault(); commitText();
      }
      if (e.key === 'Escape') removeLayers();
    });
  }

  function commitText() {
    if (!noteBox || !pendingRange) return;
    const note = noteBox.querySelector('textarea').value.trim();
    const quote = pendingQuote;
    const color = chosenColor;
    const range = pendingRange.cloneRange();
    removeLayers();
    window.getSelection().removeAllRanges();
    saveItem({
      type: 'text', color: color, quote: quote, note: note,
      createdAt: Date.now()
    }, function (count) {
      applyHighlight(range, color);
      afterSave(count);
    });
  }

  function afterSave(count) {
    // 通知侧边栏刷新 + 打开
    chrome.runtime.sendMessage({ type: 'OPEN_PANEL' }, function () {});
    loadAll(function (all) { syncFolder(location.href, (all[location.href] || {}).items); });
  }

  /* ---------- 划线高亮（CSS Custom Highlight API，不改 DOM） ---------- */
  let highlightSeq = 0;
  function applyHighlight(range, color) {
    try {
      if (!('highlights' in CSS)) return;
      const name = 'hl-' + color + '-' + (++highlightSeq);
      CSS.highlights.set(name, new Highlight(range));
    } catch (e) { /* 不支持则跳过视觉高亮，笔记仍保存 */ }
  }
  function restoreHighlights(items) {
    try {
      if (!('highlights' in CSS)) return;
      CSS.highlights.clear();
      (items || []).forEach(function (it) {
        if (it.type !== 'text' || !it.quote) return;
        const range = findTextRange(it.quote);
        if (range) CSS.highlights.set('hl-' + it.color + '-' + Math.random(), new Highlight(range));
      });
    } catch (e) {}
  }
  function findTextRange(text) {
    const needle = text.trim().slice(0, 300);
    if (!needle) return null;
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, null);
    let node;
    while ((node = walker.nextNode())) {
      const idx = node.nodeValue.indexOf(needle);
      if (idx >= 0) {
        const r = document.createRange();
        r.setStart(node, idx); r.setEnd(node, idx + needle.length);
        return r;
      }
    }
    return null;
  }

  /* ---------- 文字划选监听 ---------- */
  document.addEventListener('mouseup', function (e) {
    if (regionActive) return;
    // 点在浮层内部不处理
    if (bar && bar.contains(e.target)) return;
    if (noteBox && noteBox.contains(e.target)) return;
    setTimeout(function () {
      const sel = window.getSelection();
      if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return;
      const text = sel.toString().trim();
      if (!text) return;
      pendingRange = sel.getRangeAt(0).cloneRange();
      pendingQuote = text;
      const rect = pendingRange.getBoundingClientRect();
      makeBar(rect.left + rect.width / 2, rect.top);
    }, 10);
  });

  /* ---------- 右键：选图 ---------- */
  chrome.runtime.onMessage.addListener(function (msg, sender, sendResponse) {
    if (msg.type === 'PICK_IMAGE') {
      saveItem({ type: 'image', color: chosenColor, quote: msg.srcUrl, note: '', createdAt: Date.now() },
        function (count) { afterSave(count); });
      sendResponse({ ok: true });
    } else if (msg.type === 'START_REGION') {
      startRegion();
      sendResponse({ ok: true });
    }
    return true;
  });

  /* ---------- 框选区域 ---------- */
  function startRegion() {
    if (regionActive) return;
    regionActive = true;
    removeLayers();
    ensureCss();
    const hint = document.createElement('div');
    hint.className = 'hl-region-hint';
    hint.textContent = '拖动鼠标框选区域，按 Esc 取消';
    document.body.appendChild(hint);

    const mask = document.createElement('div');
    mask.className = 'hl-region-mask';
    const box = document.createElement('div');
    box.className = 'hl-region-box';
    mask.appendChild(box);
    document.body.appendChild(mask);

    let sx = 0, sy = 0, ex = 0, ey = 0, dragging = false;

    function onDown(e) {
      dragging = true; sx = e.clientX; sy = e.clientY; ex = sx; ey = sy;
      drawBox();
    }
    function onMove(e) {
      if (!dragging) return;
      ex = e.clientX; ey = e.clientY; drawBox();
    }
    function drawBox() {
      box.style.left = Math.min(sx, ex) + 'px';
      box.style.top = Math.min(sy, ey) + 'px';
      box.style.width = Math.abs(ex - sx) + 'px';
      box.style.height = Math.abs(ey - sy) + 'px';
    }
    function cleanup() {
      mask.remove(); hint.remove(); regionActive = false;
      document.removeEventListener('mousedown', onDown, true);
      document.removeEventListener('mousemove', onMove, true);
      document.removeEventListener('mouseup', onUp, true);
      document.removeEventListener('keydown', onKey, true);
    }
    function onKey(e) { if (e.key === 'Escape') cleanup(); }
    function onUp() {
      if (!dragging) return;
      dragging = false;
      const rect = {
        x: Math.min(sx, ex), y: Math.min(sy, ey),
        w: Math.abs(ex - sx), h: Math.abs(ey - sy)
      };
      cleanup();
      if (rect.w < 10 || rect.h < 10) return;
      grabRegion(rect, function (dataUrl) {
        saveItem({
          type: 'region', color: chosenColor, quote: '框选区域截图',
          note: '', image: dataUrl, createdAt: Date.now()
        }, function (count) { afterSave(count); });
      });
    }
    document.addEventListener('mousedown', onDown, true);
    document.addEventListener('mousemove', onMove, true);
    document.addEventListener('mouseup', onUp, true);
    document.addEventListener('keydown', onKey, true);
  }

  function grabRegion(rect, cb) {
    chrome.runtime.sendMessage({ type: 'CAPTURE_VISIBLE' }, function (res) {
      if (!res || !res.ok || !res.dataUrl) { cb(null); return; }
      const img = new Image();
      img.onload = function () {
        try {
          const scale = img.width / window.innerWidth;
          const canvas = document.createElement('canvas');
          const maxW = 1200;
          let w = Math.round(rect.w * scale), h = Math.round(rect.h * scale);
          if (w > maxW) { const k = maxW / w; w = maxW; h = Math.round(h * k); }
          canvas.width = w; canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, rect.x * scale, rect.y * scale, rect.w * scale, rect.h * scale, 0, 0, w, h);
          cb(canvas.toDataURL('image/jpeg', 0.75).split(',')[1] || '');
        } catch (e) { cb(''); }
      };
      img.onerror = function () { cb(''); };
      img.src = res.dataUrl;
    });
  }

  /* ---------- 工具函数 ---------- */
  function escapeText(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }
  function shorten(s, n) { return s.length > n ? s.slice(0, n) + '…' : s; }

  // 页面加载后恢复已有高亮
  loadAll(function (all) {
    const cur = all[location.href];
    if (cur && cur.items) restoreHighlights(cur.items);
  });

  // 侧边栏请求当前页数据
  chrome.runtime.onMessage.addListener(function (msg, sender, sendResponse) {
    if (msg.type === 'GET_CURRENT') {
      loadAll(function (all) {
        sendResponse({ url: location.href, title: document.title, items: (all[location.href] || {}).items || [] });
      });
      return true;
    }
    if (msg.type === 'DELETE_ITEM') {
      loadAll(function (all) {
        const cur = all[location.href];
        if (cur && cur.items) {
          cur.items.splice(msg.index, 1);
          const obj = {}; obj[NOTES_KEY] = all;
          chrome.storage.local.set(obj, function () { sendResponse({ ok: true }); });
        } else sendResponse({ ok: true });
      });
      return true;
    }
    if (msg.type === 'UPDATE_ITEM') {
      loadAll(function (all) {
        const cur = all[location.href];
        if (cur && cur.items && cur.items[msg.index]) {
          cur.items[msg.index].note = msg.note;
          const obj = {}; obj[NOTES_KEY] = all;
          chrome.storage.local.set(obj, function () {
            syncFolder(location.href, cur.items);
            sendResponse({ ok: true });
          });
        } else sendResponse({ ok: false });
      });
      return true;
    }
  });
})();
