/* 轻量 Markdown 渲染器：无外部依赖，纯本地。挂到 window.HLMarkdown */
(function (global) {
  'use strict';

  function escapeHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function inline(s) {
    s = escapeHtml(s);
    // 行内代码先占位，避免内部符号被后续规则处理
    var codes = [];
    s = s.replace(/`([^`]+)`/g, function (_, c) {
      codes.push('<code>' + c + '</code>');
      return '\u0000C' + (codes.length - 1) + '\u0000';
    });
    s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    s = s.replace(/(^|[^*])\*([^*]+)\*/g, '$1<em>$2</em>');
    s = s.replace(/~~([^~]+)~~/g, '<del>$1</del>');
    s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g,
      '<a href="$2" target="_blank" rel="noreferrer">$1</a>');
    s = s.replace(/\u0000C(\d+)\u0000/g, function (_, i) { return codes[+i]; });
    return s;
  }

  var BLOCK_RE = /^(#{1,6}\s|```|>|\s*[-*+]\s+|\s*\d+[.)]\s+)/;

  function render(src) {
    if (!src) return '';
    var lines = String(src).replace(/\r\n?/g, '\n').split('\n');
    var out = [];
    var i = 0;
    var listType = null;

    function closeList() {
      if (listType) { out.push(listType === 'ul' ? '</ul>' : '</ol>'); listType = null; }
    }

    while (i < lines.length) {
      var line = lines[i];

      // 代码块
      var fence = line.match(/^\s*```(\w*)\s*$/);
      if (fence) {
        closeList();
        var lang = fence[1] || '';
        var code = [];
        i++;
        while (i < lines.length && !/^\s*```\s*$/.test(lines[i])) { code.push(lines[i]); i++; }
        i++; // 跳过结束 fence
        out.push('<pre' + (lang ? ' data-lang="' + escapeHtml(lang) + '"' : '') + '><code>' +
          escapeHtml(code.join('\n')) + '</code></pre>');
        continue;
      }

      // 标题
      var h = line.match(/^(#{1,6})\s+(.*)$/);
      if (h) {
        closeList();
        var n = Math.min(h[1].length, 6);
        out.push('<h' + n + '>' + inline(h[2]) + '</h' + n + '>');
        i++;
        continue;
      }

      // 分割线
      if (/^\s*(---+|\*\*\*+|___+)\s*$/.test(line)) {
        closeList(); out.push('<hr>'); i++; continue;
      }

      // 引用
      if (/^\s*>\s?/.test(line)) {
        closeList();
        var q = [];
        while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
          q.push(lines[i].replace(/^\s*>\s?/, '')); i++;
        }
        out.push('<blockquote>' + render(q.join('\n')) + '</blockquote>');
        continue;
      }

      // 无序列表
      if (/^\s*[-*+]\s+/.test(line)) {
        if (listType !== 'ul') { closeList(); out.push('<ul>'); listType = 'ul'; }
        out.push('<li>' + inline(line.replace(/^\s*[-*+]\s+/, '')) + '</li>');
        i++; continue;
      }

      // 有序列表
      if (/^\s*\d+[.)]\s+/.test(line)) {
        if (listType !== 'ol') { closeList(); out.push('<ol>'); listType = 'ol'; }
        out.push('<li>' + inline(line.replace(/^\s*\d+[.)]\s+/, '')) + '</li>');
        i++; continue;
      }

      closeList();
      if (line.trim() === '') { i++; continue; }

      // 普通段落：合并连续非空行
      var para = [];
      while (i < lines.length && lines[i].trim() !== '' && !BLOCK_RE.test(lines[i])) {
        para.push(inline(lines[i])); i++;
      }
      if (para.length) out.push('<p>' + para.join('<br>') + '</p>');
      else i++;
    }
    closeList();
    return out.join('\n');
  }

  global.HLMarkdown = { render: render, escapeHtml: escapeHtml };
})(typeof window !== 'undefined' ? window : this);
