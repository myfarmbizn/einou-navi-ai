/* モデル抽象層：off（指示文の組み立てのみ）/ anthropic / gemini
   キー・設定は localStorage のみ。当社サーバーには何も送らない。 */
const AIENV = {
  get provider() { return localStorage.getItem("einou.provider") || "off"; },
  set provider(v) { localStorage.setItem("einou.provider", v); },
  key(p) { return localStorage.getItem("einou.key." + p) || ""; },
  setKey(p, v) {
    if (v) localStorage.setItem("einou.key." + p, v);
    else localStorage.removeItem("einou.key." + p);
  },
  clearKeys() {
    ["anthropic", "gemini"].forEach(p => localStorage.removeItem("einou.key." + p));
  },
  model(p, fallback) { return localStorage.getItem("einou.model." + p) || fallback; },
  setModel(p, v) {
    if (v) localStorage.setItem("einou.model." + p, v);
    else localStorage.removeItem("einou.model." + p);
  }
};

/* messages: [{role:"system"|"user"|"assistant", content:string}]
   返り値: {mode:"prompt", text} | {mode:"answer", text} */
async function callAI(messages, opts = {}) {
  const provider = opts.provider || AIENV.provider;
  const config = opts.config || window.EINOU_CONFIG || { models: {} };

  if (provider === "off") {
    const text = messages.map(m =>
      (m.role === "system" ? "【指示】\n" : m.role === "user" ? "【入力】\n" : "【参考回答】\n") + m.content
    ).join("\n\n");
    return { mode: "prompt", text };
  }

  if (provider === "anthropic") {
    const key = AIENV.key("anthropic");
    if (!key) throw new Error("ClaudeのAPIキーが設定されていません（設定パネルから入力）");
    const model = AIENV.model("anthropic", (config.models.anthropic || {}).model || "claude-sonnet-5");
    const system = messages.filter(m => m.role === "system").map(m => m.content).join("\n\n");
    const rest = messages.filter(m => m.role !== "system");
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": key,
        "anthropic-version": "2023-06-01",
        "anthropic-dangerous-direct-browser-access": "true"
      },
      body: JSON.stringify({ model, max_tokens: 1500, system, messages: rest })
    });
    if (!res.ok) throw new Error("Claude API エラー: HTTP " + res.status + " " + (await res.text()).slice(0, 200));
    const data = await res.json();
    return { mode: "answer", text: (data.content || []).map(c => c.text || "").join("") };
  }

  if (provider === "gemini") {
    const key = AIENV.key("gemini");
    if (!key) throw new Error("GeminiのAPIキーが設定されていません（設定パネルから入力）");
    const model = AIENV.model("gemini", (config.models.gemini || {}).model || "gemini-2.5-flash");
    const system = messages.filter(m => m.role === "system").map(m => m.content).join("\n\n");
    const contents = messages.filter(m => m.role !== "system").map(m => ({
      role: m.role === "assistant" ? "model" : "user",
      parts: [{ text: m.content }]
    }));
    const url = "https://generativelanguage.googleapis.com/v1beta/models/" +
      encodeURIComponent(model) + ":generateContent?key=" + encodeURIComponent(key);
    const body = { contents };
    if (system) body.systemInstruction = { parts: [{ text: system }] };
    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body)
    });
    if (!res.ok) throw new Error("Gemini API エラー: HTTP " + res.status + " " + (await res.text()).slice(0, 200));
    const data = await res.json();
    const parts = (((data.candidates || [])[0] || {}).content || {}).parts || [];
    return { mode: "answer", text: parts.map(p => p.text || "").join("") };
  }

  throw new Error("未対応のプロバイダ: " + provider);
}
