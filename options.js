/* 划线随手记 - 设置页 */
(function () {
  'use strict';

  const NOTES_KEY = 'hlNotesData';
  const SETTINGS_KEY = 'hlSettings';
  const $ = function (id) { return document.getElementById(id); };

  function msg(t, err) {
    $('msg').textContent = t;
    $('msg').style.color = err ? '#c0392b' : '#18803f';
  }

  /* ---- IndexedDB 存目录句柄（chrome.storage 不能存 FileSystemHandle） ---- */
  function openDB() {
    return new Promise(function (resolve, reject) {
      const req = indexedDB.open('hl-notes-fs', 1);
      req.onupgradeneeded = function () {
        if (!req.result.objectStoreNames.contains('handles')) req.result.createObjectStore('handles');
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error); };
    });
  }
  async function saveHandle(handle, key) {
    const db = await openDB();
    return new Promise(function (resolve, reject) {
      const tx = db.transaction('handles', 'readwrite');
      tx.objectStore('handles').put(handle, key || 'root');
      tx.oncomplete = function () { resolve(); };
      tx.onerror = function () { reject(tx.error); };
    });
  }
  async function getHandle(key) {
    const db = await openDB();
    return new Promise(function (resolve, reject) {
      const tx = db.transaction('handles', 'readonly');
      const g = tx.objectStore('handles').get(key || 'root');
      g.onsuccess = function () { resolve(g.result || null); };
      g.onerror = function () { reject(g.error); };
    });
  }
  async function clearHandle(key) {
    const db = await openDB();
    return new Promise(function (resolve) {
      const tx = db.transaction('handles', 'readwrite');
      tx.objectStore('handles').delete(key || 'root');
      tx.oncomplete = function () { resolve(); };
    });
  }

  function getSettings(cb) {
    chrome.storage.local.get(SETTINGS_KEY, function (res) { cb(res[SETTINGS_KEY] || {}); });
  }
  function setSettings(obj, cb) {
    chrome.storage.local.get(SETTINGS_KEY, function (res) {
      const cur = res[SETTINGS_KEY] || {};
      Object.assign(cur, obj);
      const o = {}; o[SETTINGS_KEY] = cur;
      chrome.storage.local.set(o, function () { cb && cb(cur); });
    });
  }

  async function refreshState() {
    const handle = await getHandle();
    let name = '未设置';
    if (handle) {
      // 尝试确认权限
      let perm = await handle.queryPermission({ mode: 'readwrite' });
      name = handle.name + (perm === 'granted' ? '' : '（需重新授权）');
    }
    $('folderState').textContent = name;
    getSettings(function (s) {
      $('folderEnabled').checked = !!(s.folderEnabled && handle);
    });
  }

  $('chooseBtn').onclick = async function () {
    try {
      const handle = await window.showDirectoryPicker({ mode: 'readwrite' });
      const perm = await handle.requestPermission({ mode: 'readwrite' });
      if (perm !== 'granted') { msg('文件夹权限被拒绝', true); return; }
      await saveHandle(handle);
      setSettings({ folderEnabled: true, folderName: handle.name });
      await refreshState();
      msg('已绑定文件夹：' + handle.name);
    } catch (e) {
      if (e && e.name === 'AbortError') msg('已取消选择');
      else msg('选择失败：' + (e && e.message ? e.message : e), true);
    }
  };

  $('revokeBtn').onclick = async function () {
    await clearHandle();
    setSettings({ folderEnabled: false, folderName: '' });
    await refreshState();
    msg('已取消文件夹绑定，笔记仍保存在浏览器本地');
  };

  $('folderEnabled').onchange = async function () {
    const on = $('folderEnabled').checked;
    const handle = await getHandle();
    if (on && !handle) {
      $('folderEnabled').checked = false;
      msg('请先选择一个文件夹', true);
      return;
    }
    setSettings({ folderEnabled: on });
    msg(on ? '已开启文件夹同步' : '已关闭文件夹同步（浏览器本地仍保存）');
  };

  /* ---- 单个笔记文件（快速记录追加目标） ---- */
  async function refreshQuickFile() {
    const handle = await getHandle('quickFile');
    let name = '未设置';
    if (handle) {
      let perm = await handle.queryPermission({ mode: 'readwrite' });
      name = handle.name + (perm === 'granted' ? '' : '（需重新授权）');
    }
    $('quickFileState').textContent = name;
  }

  $('chooseQuickFileBtn').onclick = async function () {
    try {
      // showSaveFilePicker：选一个已存在或新建的 .md 文件
      const handle = await window.showSaveFilePicker({
        suggestedName: '我的笔记.md',
        types: [{
          description: 'Markdown 笔记',
          accept: { 'text/markdown': ['.md'], 'text/plain': ['.txt'] }
        }]
      });
      const perm = await handle.requestPermission({ mode: 'readwrite' });
      if (perm !== 'granted') { msg('文件权限被拒绝', true); return; }
      await saveHandle(handle, 'quickFile');
      await refreshQuickFile();
      msg('已绑定笔记文件：' + handle.name + '，快速记录将追加到该文件');
    } catch (e) {
      if (e && e.name === 'AbortError') msg('已取消选择');
      else msg('选择失败：' + (e && e.message ? e.message : e), true);
    }
  };

  $('revokeQuickFileBtn').onclick = async function () {
    await clearHandle('quickFile');
    await refreshQuickFile();
    msg('已取消笔记文件绑定，快速记录仍保存在浏览器本地');
  };

  // 数据管理
  chrome.storage.local.get(NOTES_KEY, function (res) {
    const all = res[NOTES_KEY] || {};
    const urls = Object.keys(all);
    const total = urls.reduce(function (n, u) { return n + ((all[u].items || []).length); }, 0);
    $('stat').textContent = '共 ' + urls.length + ' 个网页 · ' + total + ' 条笔记，保存在本机浏览器。';
  });

  $('exportAllBtn').onclick = function () {
    chrome.storage.local.get(NOTES_KEY, function (res) {
      const all = res[NOTES_KEY] || {};
      const lines = ['# 划线随手记 · 全部笔记', ''];
      Object.keys(all).forEach(function (url) {
        lines.push('# ' + (all[url].title || url));
        lines.push('> ' + url, '');
        (all[url].items || []).forEach(function (it, i) {
          lines.push('## ' + (i + 1) + '. ' + (it.type === 'text' ? '划线' : it.type === 'image' ? '图片' : it.type === 'quick' ? '速记' : '框选'));
          if (it.quote) { lines.push('', '**原文**：' + it.quote); }
          if (it.image) { lines.push('', '![截图](data:image/png;base64,' + it.image + ')'); }
          lines.push('', it.note || '（无笔记）', '');
        });
      });
      const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = '划线随手记-全部笔记.md';
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
      msg('已导出全部笔记');
    });
  };

  $('clearBtn').onclick = function () {
    if (!confirm('确定清空所有笔记？此操作不可恢复（若已绑定文件夹，文件不会被删除）。')) return;
    const o = {}; o[NOTES_KEY] = {};
    chrome.storage.local.set(o, function () { msg('已清空所有笔记'); });
  };

  refreshState();
  refreshQuickFile();
})();
