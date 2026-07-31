/* 実配信E2E（v2）：ページ200・JSON整合・内部判断ロジック・スタイル規律の機械検査 */
const BASE = "http://localhost:8931/";
let pass = 0, fail = 0;
const ok = (name, cond, note = "") => {
  if (cond) { pass++; console.log("PASS " + name); }
  else { fail++; console.log("FAIL " + name + (note ? " — " + note : "")); }
};

(async () => {
  const pages = ["index.html", "soudan.html", "kiroku.html", "chishiki.html", "security.html"];
  const bodies = {};
  for (const p of pages) {
    const r = await fetch(BASE + p);
    ok("HTTP200 " + p, r.status === 200, "status=" + r.status);
    bodies[p] = await r.text();
  }

  const demoRes = await fetch(BASE + "demo.html");
  ok("demo.html は配信されない", demoRes.status === 404, "status=" + demoRes.status);
  ok("index に demo への導線なし", !bodies["index.html"].includes("demo.html"));

  const jsons = {};
  for (const j of ["data/knowledge.json", "data/logic.json", "data/regions.json", "data/config.json", "data/trees.json"]) {
    const r = await fetch(BASE + j);
    ok("HTTP200 " + j, r.status === 200);
    try { jsons[j] = await r.json(); ok("JSONパース " + j, true); }
    catch (e) { ok("JSONパース " + j, false, e.message); }
  }

  const cards = jsons["data/knowledge.json"] || [];
  const logics = jsons["data/logic.json"] || [];
  const regions = jsons["data/regions.json"] || [];
  const cardIds = new Set(cards.map(c => c.id));

  ok("カードにスキーマ必須項目", cards.every(c =>
    c.id && c.title && c.body && c.tags && c.tags.sendo && c.tags.dedokoro && c.tags.dedokoro.kind));

  ok("判断ロジックが1本以上", logics.length >= 1);
  for (const l of logics) {
    ok("logic " + l.id + " 必須項目", !!(l.id && l.title && Array.isArray(l.triggers) && l.triggers.length &&
      Array.isArray(l.steps) && l.steps.length && Array.isArray(l.answer_format) && l.answer_format.length));
    const refsOk = (l.refs || []).every(r => cardIds.has(r));
    ok("logic " + l.id + " refs先カードの存在", refsOk);
  }

  ok("地域パックが1件以上", regions.length >= 1);
  ok("地域パック必須項目", regions.every(r => r.id && r.name && Array.isArray(r.notes)));

  ok("soudan に旧ステッパーなし", !/stepper|tree-select|判断木を選んで/.test(bodies["soudan.html"]));
  ok("soudan に聞き返し前提の文言なし", !bodies["soudan.html"].includes("はい／いいえで進めます"));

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

  ok("フッタ免責文", pages.every(p => bodies[p].includes("ui.js")));

  console.log("\n合計: PASS " + pass + " / FAIL " + fail);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.log("E2E実行エラー: " + e.message); process.exit(1); });
