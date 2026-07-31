/* 共通UI：ヘッダ・フッタ・帯 */
const UI = {
  ICONS: {
    leaf: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#1E6B45" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21c-4-2-7-6-7-11 6 0 11 3 11 11"/><path d="M12 21c0-6 3-11 7-15 1 5 0 11-7 15z"/></svg>',
    chat: '<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#1E6B45" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a8 8 0 0 1-8 8H4l2-3a8 8 0 1 1 15-5z"/></svg>',
    mic: '<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#1E6B45" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0"/><path d="M12 18v3"/></svg>',
    book: '<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#1E6B45" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z"/><path d="M4 19a2 2 0 0 1 2-2h13"/></svg>',
    shield: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#1E6B45" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/></svg>',
    micWhite: '<svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0"/><path d="M12 18v3"/></svg>'
  },
  header(active) {
    const links = [
      ["index.html", "はじめに"],
      ["soudan.html", "相談する"],
      ["kiroku.html", "記録する"],
      ["chishiki.html", "知識をみる"],
      ["security.html", "データの扱い"]
    ];
    const nav = links.map(([href, label]) =>
      `<a href="${href}" class="${active === href ? "active" : ""}">${label}</a>`).join("");
    return `<header class="site-header">
      <a class="brand" href="index.html">${UI.ICONS.leaf}<span>営農ナビAI</span><span class="beta">試作版</span></a>
      <nav class="site-nav">${nav}</nav>
    </header>`;
  },
  footer() {
    return `<footer class="site-footer">
      株式会社マイファーム 営農ナビAI（試作版）／このツールは営農判断の参考情報を提供するものであり、最終判断は利用者が行ってください。<br>
      データは端末内（この端末のブラウザ）に保存され、外部送信は利用者が有効にしたAI呼び出しのみです。
    </footer>`;
  },
  mount(active) {
    document.body.insertAdjacentHTML("afterbegin", UI.header(active));
    document.body.insertAdjacentHTML("beforeend", UI.footer());
  },
  esc(s) {
    return String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  },
  csvDownload(filename, rows) {
    const csv = rows.map(r => r.map(v => `"${String(v ?? "").replace(/"/g, '""')}"`).join(",")).join("\r\n");
    const blob = new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
    URL.revokeObjectURL(a.href);
  }
};
