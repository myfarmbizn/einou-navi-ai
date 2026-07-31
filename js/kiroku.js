/* 音声記録→台帳化。認識はブラウザの機能（Web Speech API）。非対応なら手入力。 */
const Kiroku = {
  rec: null, listening: false,

  supported() {
    return "webkitSpeechRecognition" in window || "SpeechRecognition" in window;
  },

  start(onText, onState) {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    const rec = new SR();
    rec.lang = "ja-JP";
    rec.interimResults = true;
    rec.continuous = false;
    rec.onresult = e => {
      let text = "";
      for (const r of e.results) text += r[0].transcript;
      onText(text, e.results[e.results.length - 1].isFinal);
    };
    rec.onend = () => { Kiroku.listening = false; onState(false); };
    rec.onerror = e => { Kiroku.listening = false; onState(false, e.error); };
    rec.start();
    Kiroku.rec = rec;
    Kiroku.listening = true;
    onState(true);
  },

  stop() { if (Kiroku.rec) Kiroku.rec.stop(); },

  WORKS: ["定植", "播種", "収穫", "防除", "除草", "追肥", "灌水", "かん水", "出荷", "耕運", "耕うん", "片付け", "誘引", "摘心", "摘果", "調整", "選別", "袋詰め", "マルチ張り", "施肥"],

  /* 正規表現ベースの仕分け */
  parse(text) {
    const row = { hojo: "", sagyo: "", hinmoku: "", hito: "", jikan: "", suryo: "", memo: "", genbun: text };
    let rest = text;

    const hojo = rest.match(/(\d+)\s*番\s*(?:圃場|ほ場|ハウス)|(?:圃場|ほ場|ハウス)\s*(\d+)/);
    if (hojo) { row.hojo = (hojo[1] || hojo[2]) + "番"; rest = rest.replace(hojo[0], ""); }

    const jikan = rest.match(/(\d{1,2})\s*時\s*(半)?\s*(?:から|〜|~|ー|-)\s*(\d{1,2})\s*時\s*(半)?/);
    if (jikan) {
      row.jikan = jikan[1] + "時" + (jikan[2] || "") + "〜" + jikan[3] + "時" + (jikan[4] || "");
      rest = rest.replace(jikan[0], "");
    }

    const suryo = rest.match(/(\d+(?:\.\d+)?)\s*(株|本|袋|箱|kg|キロ|リットル|L|ケース|枚)/);
    if (suryo) { row.suryo = suryo[1] + suryo[2]; rest = rest.replace(suryo[0], ""); }

    for (const w of Kiroku.WORKS) {
      if (rest.includes(w)) { row.sagyo = w; rest = rest.replace(w, ""); break; }
    }

    const hinmoku = rest.match(/(キャベツ|レタス|ブロッコリー|タマネギ|たまねぎ|ネギ|ねぎ|トマト|ミニトマト|キュウリ|きゅうり|ナス|なす|ピーマン|ホウレンソウ|ほうれん草|コマツナ|小松菜|ダイコン|大根|ニンジン|人参|ジャガイモ|じゃがいも|サツマイモ|さつまいも|サトウキビ|イネ|稲|米|キク|菊|花)/);
    if (hinmoku) { row.hinmoku = hinmoku[1]; rest = rest.replace(hinmoku[0], ""); }

    const hito = [];
    const hitoRe = /([一-龥]{1,4}|[ぁ-ん]{2,4}|[ァ-ヶ]{2,6})(?:さん)?(?:と|、)?/g;
    const restClean = rest.replace(/[、。\s]/g, "、");
    for (const seg of restClean.split("、")) {
      const s = seg.replace(/さん$/, "").trim();
      if (!s) continue;
      if (/^\d+$/.test(s)) continue;
      if (s.length >= 1 && s.length <= 4 && /^[一-龥ぁ-んァ-ヶ]+$/.test(s) && !Kiroku.WORKS.includes(s)) {
        const parts = s.split("と").filter(Boolean);
        parts.forEach(p => { if (p.length <= 4) hito.push(p); });
      } else if (s) {
        row.memo += (row.memo ? "・" : "") + s;
      }
    }
    row.hito = hito.join("・");
    return row;
  },

  ledger() { return JSON.parse(localStorage.getItem("einou.ledger") || "[]"); },
  add(row) {
    const rows = Kiroku.ledger();
    row.at = new Date().toLocaleString("ja-JP");
    rows.push(row);
    localStorage.setItem("einou.ledger", JSON.stringify(rows.slice(-500)));
    return rows;
  },
  clear() { localStorage.removeItem("einou.ledger"); },
  csv() {
    return [["記録日時", "圃場", "品目", "作業", "担当", "時間", "数量", "メモ", "原文"]]
      .concat(Kiroku.ledger().map(r => [r.at, r.hojo, r.hinmoku, r.sagyo, r.hito, r.jikan, r.suryo, r.memo, r.genbun]));
  }
};
