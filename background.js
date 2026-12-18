/* 划线随手记 - 后台服务 */
'use strict';

const NOTES_KEY = 'hlNotesData';      // { [url]: { title, url, items: [], updatedAt } }

// 侧边栏：点击图标即打开
chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(function () {});

// 右键菜单
chrome.runtime.onInstalled.addListener(function () {
  try {
    chrome.contextMenus.create({ id: 'hlImage', title: '选图为笔记', contexts: ['image'] });
    chrome.contextMenus.create({ id: 'hlRegion', title: '框选区域为笔记', contexts: ['page', 'selection'] });
  } catch (e) { /* 已存在 */ }
});

chrome.contextMenus.onClicked.addListener(function (info, tab) {
  if (!tab) return;
  if (info.menuItemId === 'hlImage' && info.srcUrl) {
    chrome.tabs.sendMessage(tab.id, { type: 'PICK_IMAGE', srcUrl: info.srcUrl }).catch(function () {});
  } else if (info.menuItemId === 'hlRegion') {
    chrome.tabs.sendMessage(tab.id, { type: 'START_REGION' }).catch(function () {});
  }
});

// 消息路由
chrome.runtime.onMessage.addListener(function (msg, sender, sendResponse) {
  if (!msg || !msg.type) return;

  switch (msg.type) {
    case 'OPEN_PANEL':
      if (sender.tab && sender.tab.id != null) {
        chrome.sidePanel.open({ tabId: sender.tab.id }).then(function () { sendResponse({ ok: true }); })
          .catch(function (e) { sendResponse({ ok: false, error: String(e) }); });
        return true;
      }
      sendResponse({ ok: false });
      return true;

    case 'CAPTURE_VISIBLE':
      // 当前窗口可见区域截图（返回 dataURL，交给内容脚本按区域裁剪）
      chrome.tabs.captureVisibleTab(null, { format: 'png' }, function (dataUrl) {
        if (chrome.runtime.lastError) sendResponse({ ok: false, error: chrome.runtime.lastError.message });
        else sendResponse({ ok: true, dataUrl: dataUrl });
      });
      return true;

    case 'SYNC_FOLDER':
      // 写入本地文件夹（若用户已授权）
      writeToFolder(msg.payload).then(function (r) { sendResponse(r); })
        .catch(function (e) { sendResponse({ ok: false, error: String(e) }); });
      return true;
  }
  return false;
});

/* ---------- 本地文件夹写入 ---------- */
function safeFileName(name) {
  return String(name || 'note').replace(/[\\/:*?"<>|]/g, '_').slice(0, 80);
}

async function getDirHandle() {
  // 目录句柄保存在 IndexedDB（chrome.storage 不能存 FileSystemHandle）
  return new Promise(function (resolve, reject) {
    const req = indexedDB.open('hl-notes-fs', 1);
    req.onupgradeneeded = function () {
      if (!req.result.objectStoreNames.contains('handles')) req.result.createObjectStore('handles');
    };
    req.onsuccess = function () {
      const db = req.result;
      const tx = db.transaction('handles', 'readonly');
      const g = tx.objectStore('handles').get('root');
      g.onsuccess = function () { resolve(g.result || null); };
      g.onerror = function () { reject(g.error); };
    };
    req.onerror = function () { reject(req.error); };
  });
}

async function writeToFolder(payload) {
  const handle = await getDirHandle();
  if (!handle) return { ok: false, error: '未设置存储文件夹' };

  // 权限校验
  let perm = await handle.queryPermission({ mode: 'readwrite' });
  if (perm !== 'granted') {
    perm = await handle.requestPermission({ mode: 'readwrite' });
    if (perm !== 'granted') return { ok: false, error: '文件夹写入权限被拒绝' };
  }

  const fileName = safeFileName(payload.fileName || 'notes') + '.md';
  const fileHandle = await handle.getFileHandle(fileName, { create: true });
  const writable = await fileHandle.createWritable();
  await writable.write(payload.content || '');
  await writable.close();
  return { ok: true, fileName: fileName };
}
