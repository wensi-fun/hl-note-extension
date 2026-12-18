/* 划线随手记 - 侧边栏 */
(function () {
  'use strict';

  const NOTES_KEY = 'hlNotesData';
  const $ = function (id) { return document.getElementById(id); };
  let currentUrl = '';
  let currentTitle = '';
  let currentItems = [];

  /* 获取当前活动标签页并向其内容脚本要数据 */
  function refresh() {
    chrome.tabs.query({ active: true, currentWindow: true }, function (tabs) {
      const tab = tabs && tabs[0];
      if (!tab || !tab.id) { setStatus('未找到活动页面'); return; }
      const tabUrl = tab.url || '';
      const tabTitle = tab.title || '';
      currentTitle = tabTitle;
      currentUrl = tabUrl;
      const qu = $('quickUrl');
      if (qu) qu.textContent = tabUrl ? '网址：' + tabUrl : '无法读取当前网址';

      chrome.tabs.sendMessage(tab.id, { type: 'GET_CURRENT' }, function (res) {
        if (chrome.runtime.lastError || !res) {
          // 内容脚本不可用（如浏览器内置 PDF 阅读器）时，改为直接读本地存储
          chrome.storage.local.get(NOTES_KEY, function (r) {
            const all = r[NOTES_KEY] || {};
            const cur = all[tabUrl] || {};
            currentItems = cur.items || [];
            $('pageTitle').textContent = cur.title || tabTitle || tabUrl || '无法读取';
            setStatus(cur.items && cur.items.length ? '' : '当前页面不支持划选，但可以用上方「快速记录」');
            render();
          });
          return;
        }
        currentUrl = res.url || tabUrl;
        currentItems = res.items || [];
        $('pageTitle').textContent = res.title || currentUrl;
        setStatus('');
        render();
      });
    });
  }

  function setStatus(t) { $('status').textContent = t || ''; }

  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  function render() {
    const list = $('list');
    list.innerHTML = '';
    if (!currentItems.length) {
      list.innerHTML = '<div class="empty">还没有笔记。<br>到左边网页划选一段文字试试。<br><br>右键图片 / 页面还能选图和框选。</div>';
      return;
    }

    currentItems.forEach(function (it, idx) {
      const card = document.createElement('div');
      card.className = 'card';

      const typeLabel = it.type === 'text' ? '划线' : it.type === 'image' ? '图片' : it.type === 'quick' ? '速记' : '框选';
      const color = it.color === 'green' ? 'green' : 'yellow';
      const colorBadge = it.type === 'quick' ? '' : '<span class="badge ' + color + '">' + (color === 'green' ? '浅绿' : '浅黄') + '</span>';
      let html = '<div class="head"><span>' + colorBadge +
        '<span class="badge text">' + typeLabel + '</span></span>' +
        '<span>' + (it.createdAt ? new Date(it.createdAt).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '') + '</span></div>';

      if (it.type === 'text' && it.quote) {
        html += '<div class="quote ' + color + '">' + esc(it.quote) + '</div>';
      } else if (it.type === 'image' && it.quote) {
        html += '<div class="screenshot"><img src="' + esc(it.quote) + '" alt="所选图片"></div>';
      } else if (it.type === 'region' && it.image) {
        html += '<div class="screenshot"><img src="data:image/png;base64,' + it.image + '" alt="框选区域"></div>';
      }

      html += '<div class="md">' + (window.HLMarkdown ? window.HLMarkdown.render(it.note || '') : esc(it.note)) + '</div>';
      html += '<textarea class="edit-area">' + esc(it.note || '') + '</textarea>';
      html += '<div class="edit-actions"><button class="cancel-edit">取消</button><button class="save-edit">保存</button></div>';
      html += '<div class="controls"><button data-act="edit">编辑</button><button data-act="del">删除</button></div>';

      card.innerHTML = html;

      card.querySelector('[data-act="edit"]').onclick = function () {
        const ta = card.querySelector('.edit-area');
        const acts = card.querySelector('.edit-actions');
        ta.style.display = 'block'; acts.style.display = 'flex';
        ta.focus();
      };
      card.querySelector('.cancel-edit').onclick = function () {
        card.querySelector('.edit-area').style.display = 'none';
        card.querySelector('.edit-actions').style.display = 'none';
      };
      card.querySelector('.save-edit').onclick = function () {
        const val = card.querySelector('.edit-area').value;
        sendToTab({ type: 'UPDATE_ITEM', index: idx, note: val }, function () { refresh(); });
      };
      card.querySelector('[data-act="del"]').onclick = function () {
        if (!confirm('删除这条笔记？')) return;
        sendToTab({ type: 'DELETE_ITEM', index: idx }, function () { refresh(); });
      };

      list.appendChild(card);
    });
  }

  function sendToTab(msg, cb) {
    chrome.tabs.query({ active: true, currentWindow: true }, function (tabs) {
      const tab = tabs && tabs[0];
      if (!tab || !tab.id) { cb && cb(); return; }
      chrome.tabs.sendMessage(tab.id, msg, function () { cb && cb(); });
    });
  }

  $('openPageBtn').onclick = function () {
    if (currentUrl) chrome.tabs.create({ url: currentUrl });
  };

  $('exportBtn').onclick = function () {
    const lines = ['# ' + ($('pageTitle').textContent || '网页笔记'), '', '> 来源：' + currentUrl, ''];
    currentItems.forEach(function (it, i) {
      lines.push('## ' + (i + 1) + '. ' + (it.type === 'text' ? '划线' : it.type === 'image' ? '图片' : it.type === 'quick' ? '速记' : '框选'));
      if (it.quote) { lines.push(''); lines.push('**原文**：' + it.quote); }
      if (it.image) { lines.push(''); lines.push('![截图](data:image/png;base64,' + it.image + ')'); }
      lines.push(''); lines.push(it.note || '（无笔记）'); lines.push('');
    });
    const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    const d = new Date();
    const p = function (n) { return n < 10 ? '0' + n : '' + n; };
    a.download = '划线随手记-' + d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '.md';
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
    setStatus('已导出 ' + currentItems.length + ' 条笔记');
  };

  /* ---------- 快速记录：新增一项到本地存储，并追加到单个笔记文件 ---------- */
  function setQuickTip(t, cls) {
    const el = $('quickTip');
    if (!el) return;
    el.textContent = t;
    el.className = 'quick-tip ' + (cls || '');
  }

  function appendQuickItemToStorage(note, cb) {
    chrome.storage.local.get(NOTES_KEY, function (res) {
      const all = res[NOTES_KEY] || {};
      const url = currentUrl;
      if (!all[url]) all[url] = { url: url, title: currentTitle || url, items: [], updatedAt: Date.now() };
      all[url].title = all[url].title || currentTitle || url;
      all[url].items = all[url].items || [];
      all[url].items.push({ type: 'quick', note: note, createdAt: Date.now() });
      all[url].updatedAt = Date.now();
      const o = {}; o[NOTES_KEY] = all;
      chrome.storage.local.set(o, function () { cb && cb(); });
    });
  }

  function openFSDB() {
    return new Promise(function (resolve, reject) {
      const req = indexedDB.open('hl-notes-fs', 1);
      req.onupgradeneeded = function () {
        if (!req.result.objectStoreNames.contains('handles')) req.result.createObjectStore('handles');
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error); };
    });
  }
  async function getQuickFileHandle() {
    const db = await openFSDB();
    return new Promise(function (resolve, reject) {
      const tx = db.transaction('handles', 'readonly');
      const g = tx.objectStore('handles').get('quickFile');
      g.onsuccess = function () { resolve(g.result || null); };
      g.onerror = function () { reject(g.error); };
    });
  }

  async function appendToQuickFile(entry) {
    let handle = null;
    try { handle = await getQuickFileHandle(); } catch (e) { handle = null; }
    if (!handle) return { ok: false, reason: 'no-file' };
    let perm = await handle.queryPermission({ mode: 'readwrite' });
    if (perm !== 'granted') {
      try { perm = await handle.requestPermission({ mode: 'readwrite' }); } catch (e) { perm = 'denied'; }
      if (perm !== 'granted') return { ok: false, reason: 'no-perm' };
    }
    try {
      const file = await handle.getFile();
      const size = file.size;
      const writable = await handle.createWritable({ keepExistingData: true });
      let text = entry;
      if (size === 0) text = '# 我的笔记\n\n' + entry;
      await writable.write({ type: 'write', position: size, data: (size === 0 ? '' : '\n') + text });
      await writable.close();
      return { ok: true, fileName: handle.name };
    } catch (e) {
      return { ok: false, reason: 'write-fail', error: e && e.message ? e.message : String(e) };
    }
  }

  function pad2(n) { return n < 10 ? '0' + n : '' + n; }
  function fmtTime(ts) {
    const d = new Date(ts);
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }
  function buildQuickEntry(note, ts) {
    const title = currentTitle || currentUrl;
    return '## ' + fmtTime(ts) + ' · ' + title + '\n\n' +
      '- 网址：' + currentUrl + '\n' +
      '- 记录时间：' + fmtTime(ts) + '\n\n' +
      note + '\n\n---\n';
  }

  function saveQuick() {
    const note = ($('quickNote').value || '').trim();
    if (!note) { setQuickTip('请先写点内容', 'err'); $('quickNote').focus(); return; }
    if (!currentUrl) { setQuickTip('当前页面无法读取网址', 'err'); return; }
    const ts = Date.now();
    appendQuickItemToStorage(note, function () {
      $('quickNote').value = '';
      setQuickTip('已保存到本地');
      appendToQuickFile(buildQuickEntry(note, ts)).then(function (r) {
        if (r.ok) setQuickTip('已保存并追加到 ' + r.fileName, 'ok');
        else if (r.reason === 'no-file') setQuickTip('已保存（未绑定笔记文件，可在设置页绑定）', 'ok');
        else if (r.reason === 'no-perm') setQuickTip('已保存，但文件授权已失效，请到设置页重新授权', 'err');
        else setQuickTip('已保存到本地，但写入文件失败', 'err');
      });
    });
  }

  $('quickSaveBtn').onclick = saveQuick;
  $('quickNote').addEventListener('keydown', function (e) {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); saveQuick(); }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); saveQuick(); }
  });

  // 存储变化时自动刷新
  chrome.storage.onChanged.addListener(function (changes) {
    if (changes[NOTES_KEY]) refresh();
  });

  // 标签页切换时刷新
  chrome.tabs.onActivated.addListener(refresh);
  chrome.tabs.onUpdated.addListener(function (tabId, info) {
    if (info.status === 'complete') refresh();
  });

  refresh();
})();
