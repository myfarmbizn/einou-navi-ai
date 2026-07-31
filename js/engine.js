/* 知識検索・判断木・評価ループ */
const Engine = {
  cards: [], trees: [], config: { kensa: { kinshi_go: [] }, models: {} },

  async load(base = "data/") {
    const [k, t, c] = await Promise.all([
      fetch(base + "knowledge.json").then(r => r.json()),
      fetch(base + "trees.json").then(r => r.json()),
      fetch(base + "config.json").then(r => r.json())
    ]);
    Engine.cards = k; Engine.trees = t; Engine.config = c;
    window.EINOU_CONFIG = c;
    return Engine;
  },

  card(id) { return Engine.cards.find(c => c.id === id) || null; },

  /* タグ一致＋本文語スコアの全走査 */
  searchCards(query, bamen, limit = 6) {
    const q = (query || "").toLowerCase();
    const words = q.split(/[\s、。・,]+/).filter(w => w.length >= 2);
    const scored = Engine.cards.map(c => {
      let s = 0;
      const tagvals = [].concat(c.tags.hinmoku || [], c.tags.chiiki || [], c.tags.sakugata || [], c.tags.bamen || []);
      if (bamen && (c.tags.bamen || []).includes(bamen)) s += 5;
      tagvals.forEach(v => { if (q.includes(String(v).toLowerCase())) s += 3; });
      const text = (c.title + " " + c.body).toLowerCase();
      words.forEach(w => { if (text.includes(w)) s += 1; });
      return { c, s };
    }).filter(x => x.s > 0).sort((a, b) => b.s - a.s);
    return scored.slice(0, limit).map(x => x.c);
  },

  pickTree(query) {
    const q = (query || "").toLowerCase();
    let best = null, bestScore = 0;
    Engine.trees.forEach(t => {
      let s = 0;
      if (q.includes((t.bamen || "").toLowerCase())) s += 3;
      String(t.title).split(/[「」・（）\s]/).forEach(w => {
        if (w.length >= 2 && q.includes(w.toLowerCase())) s += 2;
      });
      (t.keywords || []).forEach(w => { if (q.includes(String(w).toLowerCase())) s += 2; });
      if (s > bestScore) { best = t; bestScore = s; }
    });
    return best;
  },

  /* UIステッパー用の木歩き */
  walkTree(treeId) {
    const tree = Engine.trees.find(t => t.id === treeId);
    if (!tree) return null;
    const state = {
      tree, history: [], nodeId: tree.start,
      node() { return tree.nodes.find(n => n.id === state.nodeId); },
      answer(yes) {
        const n = state.node();
        if (!n || n.kind === "action") return;
        state.history.push({ id: n.id, q: n.q, ans: yes ? "はい" : "いいえ" });
        state.nodeId = yes ? n.yes : n.no;
      },
      back() {
        const last = state.history.pop();
        if (last) state.nodeId = last.id;
      },
      done() { const n = state.node(); return !!n && n.kind === "action"; }
    };
    return state;
  },

  treeToText(tree) {
    if (!tree) return "";
    return tree.nodes.map(n =>
      n.kind === "action"
        ? `[${n.id}] 結論: ${n.text}（根拠: ${(n.refs || []).join(", ") || "なし"}／確信度: ${n.kakushindo || "未記載"}）`
        : `[${n.id}] 質問: ${n.q} → はい:[${n.yes}] いいえ:[${n.no}]（参照: ${(n.refs || []).join(", ") || "なし"}）`
    ).join("\n");
  },

  buildPrompt(question, cards, tree) {
    const cardText = cards.map(c => {
      const d = c.tags.dedokoro || {};
      return `--- ${c.id}: ${c.title}\n${c.body}\n(出所: ${d.kind || "不明"} ${d.ref || ""}／鮮度: ${c.tags.sendo || "不明"})`;
    }).join("\n");
    const sys = [
      "あなたは産地に伴走する営農支援AIです。以下の規則を厳守してください。",
      "1. 根拠は下の知識カードだけを使い、使ったカードのID（K-xxx）を文中に引用する。",
      "2. 判断木がある場合は、その分岐を上から順になぞり、どの分岐を通ったかを示す。",
      "3. 断定しない。不確実な点・確認が必要な点は「（要確認）」と明示する。",
      "4. カードに無い数値を作らない。計算する場合は式を示す。",
      "5. 最後に「次にやること」を1〜3個、実行できる形で示す。",
      tree ? "\n【判断木】\n" + Engine.treeToText(tree) : "",
      "\n【知識カード】\n" + (cardText || "（該当カードなし。一般論であることを明示して答える）")
    ].join("\n");
    return [
      { role: "system", content: sys },
      { role: "user", content: question }
    ];
  },

  /* 検査1：ルール検査 */
  ruleCheck(answer, cards, question) {
    const results = [];
    const refHits = (answer.match(/K-\d{3}/g) || []).filter((v, i, a) => a.indexOf(v) === i);
    results.push({
      name: "出典の明示",
      pass: cards.length === 0 || refHits.length > 0,
      note: refHits.length ? "根拠ID " + refHits.join(", ") + " を引用" : "根拠IDの引用がありません"
    });
    const kinshi = (Engine.config.kensa && Engine.config.kensa.kinshi_go) || [];
    const hitWords = kinshi.filter(w => answer.includes(w));
    results.push({
      name: "断定しすぎの抑制",
      pass: hitWords.length === 0,
      note: hitWords.length ? "断定表現: " + hitWords.join("、") : "断定しすぎの表現はありません"
    });
    const known = (cards.map(c => c.body + c.title).join(" ") + " " + question);
    const nums = (answer.match(/\d+(?:\.\d+)?/g) || []).filter((v, i, a) => a.indexOf(v) === i);
    const unknownNums = nums.filter(n => !known.includes(n) && !["1", "2", "3", "0"].includes(n));
    results.push({
      name: "数値の整合",
      pass: unknownNums.length === 0,
      warn: unknownNums.length > 0,
      note: unknownNums.length ? "出所を確認できない数値: " + unknownNums.slice(0, 5).join(", ") : "回答中の数値は入力・カードと整合"
    });
    return results;
  },

  /* 検査2：AI採点（provider有効時のみ） */
  async judge(question, answer) {
    const msgs = [
      { role: "system", content: "あなたは回答の検査員です。次の回答を「正確性」「根拠の明示」「実行可能性」の3項目で各10点法で採点し、必ず次の形式のJSONだけを返してください: {\"score\":数値(3項目平均),\"comment\":\"改善点を1〜2文\"}" },
      { role: "user", content: "【質問】\n" + question + "\n\n【回答】\n" + answer }
    ];
    const res = await callAI(msgs);
    if (res.mode !== "answer") return null;
    try {
      const m = res.text.match(/\{[\s\S]*\}/);
      if (!m) return null;
      const obj = JSON.parse(m[0]);
      return { score: Number(obj.score) || 0, comment: String(obj.comment || "") };
    } catch (e) {
      return null;
    }
  },

  /* 評価ループ本体 */
  async harness(question, opts = {}) {
    const onStep = opts.onStep || (() => {});
    const bamen = opts.bamen || null;
    const cards = Engine.searchCards(question, bamen);
    const tree = opts.tree || Engine.pickTree(question);
    onStep({ type: "build", cards, tree });

    const messages = Engine.buildPrompt(question, cards, tree);
    let res;
    try {
      res = await callAI(messages);
    } catch (e) {
      onStep({ type: "error", message: e.message });
      throw e;
    }

    if (res.mode === "prompt") {
      onStep({ type: "prompt", text: res.text });
      return { mode: "prompt", prompt: res.text, cards, tree };
    }

    let answer = res.text;
    let attempts = 1;
    let checks = [];
    let judgeResult = null;

    for (; attempts <= 3; attempts++) {
      onStep({ type: "draft", answer, attempt: attempts });
      checks = Engine.ruleCheck(answer, cards, question);
      for (const c of checks) onStep({ type: "check", check: c });
      const hardFail = checks.some(c => !c.pass && !c.warn);

      if (!hardFail) {
        judgeResult = await Engine.judge(question, answer);
        if (judgeResult) onStep({ type: "judge", judge: judgeResult });
        if (!judgeResult || judgeResult.score >= 7) break;
      }
      if (attempts === 3) break;

      const feedback = checks.filter(c => !c.pass).map(c => c.name + ": " + c.note)
        .concat(judgeResult && judgeResult.score < 7 ? ["検査員コメント: " + judgeResult.comment] : [])
        .join("\n");
      onStep({ type: "retry", feedback, attempt: attempts });
      const retryMsgs = messages.concat([
        { role: "assistant", content: answer },
        { role: "user", content: "上の回答は検査で差し戻されました。次の指摘を直して、規則を守って書き直してください。\n" + feedback }
      ]);
      const r2 = await callAI(retryMsgs);
      if (r2.mode !== "answer") break;
      answer = r2.text;
      judgeResult = null;
    }

    const result = { mode: "answer", answer, cards, tree, checks, judge: judgeResult, attempts };
    Engine.log(question, result);
    onStep({ type: "final", result });
    return result;
  },

  /* 相談ログ（端末内） */
  log(question, result) {
    const logs = JSON.parse(localStorage.getItem("einou.logs") || "[]");
    logs.push({
      at: new Date().toISOString(),
      question,
      mode: result.mode,
      answer: (result.answer || "").slice(0, 2000),
      cardIds: (result.cards || []).map(c => c.id).join(" "),
      attempts: result.attempts || 0,
      checks: (result.checks || []).map(c => c.name + ":" + (c.pass ? "OK" : "NG")).join(" ")
    });
    localStorage.setItem("einou.logs", JSON.stringify(logs.slice(-200)));
  },
  logsCsv() {
    const logs = JSON.parse(localStorage.getItem("einou.logs") || "[]");
    return [["日時", "質問", "方式", "回答(冒頭)", "使用カード", "再生成回数", "検査結果"]]
      .concat(logs.map(l => [l.at, l.question, l.mode, l.answer, l.cardIds, l.attempts, l.checks]));
  }
};
