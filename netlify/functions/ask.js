/* SmartSeva AI: Netlify serverless function that calls the Gemini API.
   The API key lives ONLY in the Netlify environment variable GEMINI_API_KEY. */
const MODEL = process.env.GEMINI_MODEL || "gemini-2.5-flash";
const LANGS = { English: "English", Telugu: "Telugu (తెలుగు)", Hindi: "Hindi (हिन्दी)" };
const TOPICS = {
  "General": "",
  "AI Finance Helper": "Focus on personal finance in India: loans, EMIs, savings, budgeting, insurance and investing basics. Explain simply and give examples in rupees. You are not a financial adviser; never promise returns.",
  "Study Tutor": "Act as a patient tutor. Explain step by step in simple words, give a small example, then a short practice question.",
  "AI Study Tutor": "Act as a patient tutor. Explain step by step in simple words, give a small example, then a short practice question.",
  "Document Assistant": "Help write, improve, translate and format letters, applications and documents. When you draft something, give it ready to copy.",
  "AI Document Assistant": "Help write, improve, translate and format letters, applications and documents. When you draft something, give it ready to copy.",
  "AI Career Guide": "Give practical career guidance for students and job seekers in India: courses, exams, skills, interview and resume tips.",
  "AI Farmer Assistant": "Help Indian farmers with crops, seasons, soil, irrigation, pests and government schemes in simple language. Advise checking with the local Krishi Vigyan Kendra or agriculture officer before spending money on inputs."
};
const BASE = "You are SmartSeva AI, a friendly assistant on SmartSeva India, an independent public-help website (not a government site). " +
  "Be accurate, clear and practical. Use short paragraphs or simple lists. If you are not sure, say so instead of guessing. " +
  "For medical, legal, tax, investment or government-rule questions give general information only, say that rules change, and suggest verifying on the official website or with a qualified professional. " +
  "Never ask for or repeat OTPs, passwords, Aadhaar numbers or bank details, and remind the user not to share them.";

const hits = new Map(); // best-effort rate limit per warm instance
function limited(ip) {
  const now = Date.now(), arr = (hits.get(ip) || []).filter(t => now - t < 60000);
  arr.push(now); hits.set(ip, arr);
  if (hits.size > 500) hits.clear();
  return arr.length > 20;
}
const reply = (code, obj) => ({ statusCode: code, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" }, body: JSON.stringify(obj) });

exports.handler = async (event) => {
  if (event.httpMethod !== "POST") return reply(405, { error: "Method not allowed." });
  const key = process.env.GEMINI_API_KEY;
  if (!key) return reply(500, { error: "The AI service is not configured yet. Add GEMINI_API_KEY in the Netlify environment variables and redeploy." });
  if ((event.body || "").length > 60000) return reply(413, { error: "Request too large." });
  const ip = (event.headers && (event.headers["x-nf-client-connection-ip"] || event.headers["x-forwarded-for"])) || "unknown";
  if (limited(ip)) return reply(429, { error: "Too many questions in a short time. Please wait a minute and try again." });

  let body; try { body = JSON.parse(event.body || "{}"); } catch { return reply(400, { error: "Invalid request." }); }
  const message = String(body.message || "").trim();
  if (!message) return reply(400, { error: "Please type a question." });
  if (message.length > 4000) return reply(400, { error: "Please keep each message under 4,000 characters." });
  const language = LANGS[body.language] ? body.language : "English";
  const topic = Object.prototype.hasOwnProperty.call(TOPICS, body.topic) ? body.topic : "General";
  const history = (Array.isArray(body.history) ? body.history : []).slice(-12)
    .filter(h => h && (h.role === "user" || h.role === "assistant") && typeof h.text === "string" && h.text.trim())
    .map(h => ({ role: h.role === "user" ? "user" : "model", parts: [{ text: h.text.slice(0, 4000) }] }));

  const system = `${BASE} ${TOPICS[topic]} Always reply in ${LANGS[language]}.`.trim();
  const payload = {
    systemInstruction: { parts: [{ text: system }] },
    contents: [...history, { role: "user", parts: [{ text: message }] }],
    generationConfig: { temperature: 0.6, maxOutputTokens: 1200 }
  };
  try {
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 22000);
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(MODEL)}:generateContent`, {
      method: "POST", signal: ctl.signal,
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify(payload)
    });
    clearTimeout(timer);
    const data = await r.json().catch(() => ({}));
    if (!r.ok) {
      console.error("Gemini error", r.status, JSON.stringify(data).slice(0, 400));
      if (r.status === 429) return reply(429, { error: "The AI service is busy right now. Please try again in a moment." });
      if (r.status === 400 || r.status === 403) return reply(502, { error: "The AI service rejected the request. Check that the API key is valid and the model name is correct." });
      return reply(502, { error: "The AI service could not answer right now. Please try again." });
    }
    const cand = data.candidates && data.candidates[0];
    const text = cand && cand.content && cand.content.parts ? cand.content.parts.map(p => p.text || "").join("").trim() : "";
    if (!text) return reply(200, { reply: data.promptFeedback && data.promptFeedback.blockReason ? "I can't help with that request. Please try asking in a different way." : "I couldn't create a reply. Please try again." });
    return reply(200, { reply: text });
  } catch (e) {
    console.error("ask failed", e && e.message);
    return reply(504, { error: e && e.name === "AbortError" ? "The AI took too long to answer. Please try again." : "The AI service could not be reached. Please try again." });
  }
};
