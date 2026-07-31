/* 知識検索・内部判断ロジック・評価ループ（v2：判断はすべて内部で行い、利用者に聞き返さない） */
const Engine = {
  cards: [], logics: [], regions: [], trees: [],
  config: { kensa: { kinshi_go: [] }, models: {} },

  async load(base = "data/") {
    const fetchJson = (f, fallback) => fetch(base + f).then(r => r.ok ? r.json() : fallback).catch(() => fallback);
    const [k, l, rg, c, t] = await Promise.all([
      fetchJson("knowledge.json", []),
      fetchJson("logic.json", []),
      fetchJson("regions.json", []),
      fetchJson("config.json", {}),
      fetchJson("trees.json", [])
    ]);
    Engine.cards = k; Engine.logics = l; Engine.regions = rg; Engine.config = c; Engine.trees = t;
    window.EINOU_CONFIG = c;
    return Engine;
  },

  card(id) { return Engine.cards.find(c => c.id === id) || null; },

  /* カード内の統制語彙（プロフィール選択肢に使う） */
  options(kind) {
    const set = new Map();
    Engine.cards.forEach(c => (c.tags[kind] || []).forEach(v => set.set(v, (set.get(v) || 0) + 1)));
    return [...set.entries()].sort((a, b) => b[1] - a[1]).map(e => e[0]);
  },

  /* 場面の自動判定：logic.triggers のキーワード一致で採点し、最有力＋副1本 */
  pickLogics(query) {
    const q = (query || "").toLowerCase();
    const scored = Engine.logics.map(l => {
      let s = 0;
      (l.triggers || []).forEach(w => { if (q.includes(String(w).toLowerCase())) s += 2; });
      if (q.includes((l.bamen || "").toLowerCase())) s += 1;
      return { l, s };
    }).filter(x => x.s > 0).sort((a, b) => b.s - a.s);
    return scored.slice(0, 2).map(x => x.l);
  },

  region(name) {
    return Engine.regions.find(r => r.name === name) ||
           Engine.regions.find(r => r.name === "全国") || null;
  },

  /* タグ一致＋本文語スコア。プロフィール（品目・地域）で重み付け */
  searchCards(query, profile = {}, limit = 8) {
    const q = (query || "").toLowerCase();
    const words = q.split(/[\s、。・,]+/).filter(w => w.length >= 2);
    const scored = Engine.cards.map(c => {
      let s = 0;
      const tg = c.tags;
      if (profile.hinmoku && (tg.hinmoku || []).some(h => h === profile.hinmoku || h === "共通" || h === "全品目")) s += 2;
      if (profile.hinmoku && (tg.hinmoku || []).includes(profile.hinmoku)) s += 3;
      if (profile.chiiki && (tg.chiiki || []).some(a => a === profile.chiiki || a === "全国")) s += 1;
      if (profile.chiiki && (tg.chiiki || []).includes(profile.chiiki)) s += 3;
      (profile.bamen || []).forEach(b => { if ((tg.bamen || []).includes(b)) s += 4; });
      [].concat(tg.hinmoku || [], tg.bamen || [], tg.sakugata || []).forEach(v => {
        if (q.includes(String(v).toLowerCase())) s += 3;
      });
      const text = (c.title + " " + c.body).toLowerCase();
      words.forEach(w => { if (text.includes(w)) s += 1; });
      return { c, s };
    }).filter(x => x.s > 0).sort((a, b) => b.s - a.s);
    return scored.slice(0, limit).map(x => x.c);
  },

  /* 専門家プロンプトの構築：内部判断手順・地域の前提・知識カード・回答形式を全部埋め込む */
  buildExpertPrompt(question, profile = {}) {
    const logics = Engine.pickLogics(question);
    const bamenList = logics.map(l => l.bamen);
    const cards = Engine.searchCards(question, { ...profile, bamen: bamenList });
    const region = Engine.region(profile.chiiki || "全国");

    const persona = "あなたは" + (profile.hinmoku ? profile.hinmoku + "を含む" : "") +
      "産地に長く伴走してきた営農支援の専門家です。相談者は" +
      (profile.chiiki || "国内") + "の生産者・支援者です。" +
      "その場で専門的な回答を出してください。相談者への聞き返しはしません。";

    const logicText = logics.length
      ? logics.map(l =>
          "《" + l.id + " " + l.title + "》\n" +
          l.steps.map((s, i) => (i + 1) + ". " + s).join("\n")
        ).join("\n")
      : "（該当する定型手順なし。一般的な営農支援の手順で考える）";

    const regionText = region && region.notes && region.notes.length
      ? region.notes.map(n => "・" + n.text + "（出所: " + (n.ref || "未記載") + "）").join("\n")
      : "・（地域の前提情報なし）";

    const cardText = cards.length
      ? cards.map(c => {
          const d = c.tags.dedokoro || {};
          return "--- " + c.id + ": " + c.title + "\n" + c.body +
            "\n(出所: " + (d.kind || "不明") + " " + (d.ref || "") + "／鮮度: " + (c.tags.sendo || "不明") + ")";
        }).join("\n")
      : "（該当カードなし。一般論であることを明示して答える）";

    const fmt = (logics[0] && logics[0].answer_format) ||
      ["状況の整理", "判断", "根拠（出所つき）", "確認が必要な点", "次にやること"];

    const sys = [
      persona,
      "",
      "【内部の判断手順】回答を書く前に、次の手順を自分の頭の中でなぞって判断する。手順の途中で分からない情報があっても相談者に質問し返さず、妥当な前提を置いて進め、置いた前提は「確認が必要な点」の節に必ず列挙する。",
      logicText,
      "",
      "【地域の前提（" + (region ? region.name : "全国") + "）】",
      regionText,
      "",
      "【知識カード】根拠はこの範囲に限る。使ったカードのID（K-で始まる）を根拠の節で引用する。",
      cardText,
      "",
      "【回答の書き方】次の見出しをこの順で使う（各見出しは行頭に「■」を付ける）：",
      fmt.map(f => "■" + f).join(" ／ "),
      "規則：カードに無い数値を作らない（計算する場合は式を示す）。「必ず」「絶対に」「100%」「保証します」は使わない。専門用語には短い説明を添える。具体的で、その地域・品目の現場で明日から動ける内容にする。"
    ].join("\n");

    return {
      messages: [
        { role: "system", content: sys },
        { role: "user", content: question }
      ],
      logics, cards, region
    };
  },

  /* 検査1：ルール検査 */
  ruleCheck(answer, cards, question) {
    const results = [];
    const refHits = (answer.match(/K-[A-Z0-9\-]+/g) || []).filter((v, i, a) => a.indexOf(v) === i);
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

  /* 評価ループ本体（v2：内部判断ロジック方式） */
  async harness(question, opts = {}) {
    const onStep = opts.onStep || (() => {});
    const profile = opts.profile || {};
    const built = Engine.buildExpertPrompt(question, profile);
    onStep({ type: "build", cards: built.cards, logics: built.logics, region: built.region });

    let res;
    try {
      res = await callAI(built.messages);
    } catch (e) {
      onStep({ type: "error", message: e.message });
      throw e;
    }

    if (res.mode === "prompt") {
      const result = { mode: "prompt", prompt: res.text, cards: built.cards, logics: built.logics, region: built.region };
      Engine.log(question, result);
      onStep({ type: "prompt", text: res.text });
      return result;
    }

    let answer = res.text;
    let attempts = 1;
    let checks = [];
    let judgeResult = null;

    for (; attempts <= 3; attempts++) {
      onStep({ type: "draft", answer, attempt: attempts });
      checks = Engine.ruleCheck(answer, built.cards, question);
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
      const retryMsgs = built.messages.concat([
        { role: "assistant", content: answer },
        { role: "user", content: "上の回答は検査で差し戻されました。次の指摘を直して、規則を守って書き直してください。\n" + feedback }
      ]);
      const r2 = await callAI(retryMsgs);
      if (r2.mode !== "answer") break;
      answer = r2.text;
      judgeResult = null;
    }

    const result = {
      mode: "answer", answer,
      cards: built.cards, logics: built.logics, region: built.region,
      checks, judge: judgeResult, attempts
    };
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
      logicIds: (result.logics || []).map(l => l.id).join(" "),
      attempts: result.attempts || 0,
      checks: (result.checks || []).map(c => c.name + ":" + (c.pass ? "OK" : "NG")).join(" ")
    });
    localStorage.setItem("einou.logs", JSON.stringify(logs.slice(-200)));
  },
  logsCsv() {
    const logs = JSON.parse(localStorage.getItem("einou.logs") || "[]");
    return [["日時", "質問", "方式", "回答(冒頭)", "使用カード", "使用手順", "再生成回数", "検査結果"]]
      .concat(logs.map(l => [l.at, l.question, l.mode, l.answer, l.cardIds, l.logicIds || "", l.attempts, l.checks]));
  }
};
