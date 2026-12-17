require("dotenv").config();
const express = require("express");
const path = require("path");
const { Telegraf } = require("telegraf");

const app = express();
app.use(express.json({ limit: "32kb" }));
app.use(express.static(path.join(__dirname, "public")));

const PORT = process.env.PORT || 3000;
const ADMIN_KEY = process.env.ADMIN_KEY || "";
const BOT_TOKEN = process.env.BOT_TOKEN || "";
const GEMINI_API_KEY = process.env.GEMINI_API_KEY || "";
const AUTO_REPLY = String(process.env.AUTO_REPLY || "true").toLowerCase() === "true";

let bot = null;
let botInfo = null;
let lastError = "";
let messagesHandled = 0;
let startedAt = new Date();

function requireAdmin(req, res, next) {
  const key = req.get("x-admin-key") || req.query.key || "";
  if (!ADMIN_KEY || key !== ADMIN_KEY) return res.status(401).json({ error: "Unauthorized. Check your dashboard key." });
  next();
}

async function askGemini(prompt) {
  if (!GEMINI_API_KEY) return null;
  const endpoint = "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=" + encodeURIComponent(GEMINI_API_KEY);
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ contents: [{ parts: [{ text: "Reply helpfully and briefly. Do not claim to be a human. " + prompt }] }] })
  });
  if (!response.ok) throw new Error("Gemini API returned " + response.status);
  const data = await response.json();
  return data.candidates?.[0]?.content?.parts?.map(p => p.text || "").join("").trim() || null;
}

if (BOT_TOKEN) {
  bot = new Telegraf(BOT_TOKEN);

  bot.start((ctx) => ctx.reply("Welcome to MH Automation Bot! Send /help to see commands."));
  bot.help((ctx) => ctx.reply("Commands:\n/start - Start bot\n/help - Help\n/status - Bot status\n\nAI replies are available when enabled by the owner."));
  bot.command("status", (ctx) => ctx.reply("MH Bot is online."));

  bot.on("text", async (ctx) => {
    const text = ctx.message.text || "";
    if (text.startsWith("/")) return;
    if (!AUTO_REPLY || !GEMINI_API_KEY) return;
    // In groups, only respond when directly addressed or replied to.
    const isPrivate = ctx.chat.type === "private";
    const botName = (process.env.BOT_USERNAME || "").replace(/^@/, "").toLowerCase();
    const addressed = botName && text.toLowerCase().includes("@" + botName);
    const repliedToBot = ctx.message.reply_to_message?.from?.id === botInfo?.id;
    if (!isPrivate && !addressed && !repliedToBot) return;

    try {
      const answer = await askGemini(text);
      if (answer) {
        messagesHandled++;
        await ctx.reply(answer, { reply_to_message_id: ctx.message.message_id });
      }
    } catch (err) {
      lastError = err.message;
      console.error("AI reply error:", err.message);
    }
  });

  bot.launch().then(async () => {
    try { botInfo = await bot.telegram.getMe(); } catch (_) {}
    console.log("Telegram bot started");
  }).catch(err => {
    lastError = err.message;
    console.error("Bot launch error:", err.message);
  });

  process.once("SIGINT", () => bot.stop("SIGINT"));
  process.once("SIGTERM", () => bot.stop("SIGTERM"));
}

app.get("/health", (_req, res) => res.json({ ok: true }));
app.get("/api/status", requireAdmin, (_req, res) => {
  res.json({
    service: "MH TELEGRAM AUTOMATION",
    botConfigured: Boolean(BOT_TOKEN),
    botOnline: Boolean(botInfo),
    botUsername: botInfo?.username || null,
    autoReply: AUTO_REPLY,
    aiConfigured: Boolean(GEMINI_API_KEY),
    personalAccount: "not_connected",
    messagesHandled,
    uptimeSeconds: Math.floor((Date.now() - startedAt.getTime()) / 1000),
    lastError
  });
});
app.post("/api/test-ai", requireAdmin, async (req, res) => {
  try {
    if (!GEMINI_API_KEY) return res.status(400).json({ error: "Add GEMINI_API_KEY in Render Environment first." });
    const prompt = String(req.body?.prompt || "Say hello in Bangla.").slice(0, 500);
    const answer = await askGemini(prompt);
    res.json({ answer: answer || "No response received." });
  } catch (err) {
    lastError = err.message;
    res.status(500).json({ error: "AI request failed. Check your Gemini API key and quota." });
  }
});
app.get("*", (_req, res) => res.sendFile(path.join(__dirname, "public", "index.html")));

app.listen(PORT, () => console.log("MH dashboard listening on port " + PORT));
