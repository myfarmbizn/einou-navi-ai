/* 実配信E2E：ページ200・JSON整合・スタイル規律の機械検査 */
const BASE = "http://localhost:8931/";
let pass = 0, fail = 0;
const ok = (name, cond, note = "") => {
  if (cond) { pass++; console.log("PASS " + name); }
  else { fail++; console.log("FAIL " + name + (note ? " — " + note : "")); }
};

(async () => {
  const pages = ["index.html", "soudan.html", "kiroku.html", "chishiki.html", "security.html", "demo.html"];
  const bodies = {};
  for (const p of pages) {
    const r = await fetch(BASE + p);
    ok("HTTP200 " + p, r.status === 200, "status=" + r.status);
    bodies[p] = await r.text();
  }

  const jsons = {};
  for (const j of ["data/knowledge.json", "data/trees.json", "data/config.json"]) {
    const r = await fetch(BASE + j);
    ok("HTTP200 " + j, r.status === 200);
    try { jsons[j] = await r.json(); ok("JSONパース " + j, true); }
    catch (e) { ok("JSONパース " + j, false, e.message); }
  }

  const cards = jsons["data/knowledge.json"] || [];
  const trees = jsons["data/trees.json"] || [];
  const cardIds = new Set(cards.map(c => c.id));

  ok("カードにスキーマ必須項目", cards.every(c =>
    c.id && c.title && c.body && c.tags && c.tags.sendo && c.tags.dedokoro && c.tags.dedokoro.kind));

  for (const t of trees) {
    const nodeIds = new Set(t.nodes.map(n => n.id));
    ok("tree " + t.id + " start存在", nodeIds.has(t.start));
    let edges = true, refs = true;
    for (const n of t.nodes) {
      if (n.kind !== "action") {
        if (!nodeIds.has(n.yes) || !nodeIds.has(n.no)) edges = false;
      }
      for (const r of n.refs || []) if (!cardIds.has(r)) refs = false;
    }
    ok("tree " + t.id + " yes/no遷移先の存在", edges);
    ok("tree " + t.id + " refs先カードの存在", refs);
  }

  const css = await (await fetch(BASE + "css/style.css")).text();
  ok("CSSに黒背景なし", !/background\s*:\s*(#000|#111|#1a1a1a|black)/i.test(css));
  const cdnHits = [];
  for (const p of pages) {
    const m = bodies[p].match(/https?:\/\/[a-z0-9.\-]+/gi) || [];
    m.forEach(u => {
      const host = u.replace(/^https?:\/\//i, "");
      if (!/^(fonts\.googleapis\.com|fonts\.gstatic\.com|api\.anthropic\.com|generativelanguage\.googleapis\.com)/.test(host)) cdnHits.push(p + ":" + u);
    });
  }
  ok("外部CDNなし（許可先のみ）", cdnHits.length === 0, cdnHits.join(", "));

  const emoji = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
  for (const p of pages) ok("絵文字なし " + p, !emoji.test(bodies[p]));

  ok("フッタ免責文", pages.every(p => p === "demo.html" || bodies[p].includes("最終判断は利用者が行って") || bodies[p].includes("ui.js")));

  console.log("\n合計: PASS " + pass + " / FAIL " + fail);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.log("E2E実行エラー: " + e.message); process.exit(1); });
