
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
const BOT_USERNAME = (process.env.BOT_USERNAME || "").replace(/^@/, "");
const GEMINI_API_KEY = process.env.GEMINI_API_KEY || "";
const GEMINI_MODEL =
  process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";

const AUTO_REPLY =
  String(process.env.AUTO_REPLY || "true").toLowerCase() === "true";

let bot = null;
let botInfo = null;
let botOnline = false;
let botError = "";
let aiError = "";
let messagesHandled = 0;
let startedAt = Date.now();
let retryCount = 0;

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

function requireAdmin(req, res, next) {
  const key = req.get("x-admin-key") || "";

  if (!ADMIN_KEY || key !== ADMIN_KEY) {
    return res.status(401).json({
      error: "Unauthorized. Check ADMIN_KEY."
    });
  }

  next();
}

// GEMINI AI
async function askGemini(prompt) {
  if (!GEMINI_API_KEY) {
    throw new Error("GEMINI_API_KEY is missing.");
  }

  const url =
    `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30000);

  try {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": GEMINI_API_KEY
      },
      body: JSON.stringify({
        contents: [{
          role: "user",
          parts: [{
            text:
              "You are MH AI, a helpful Telegram assistant. " +
              "Reply in the language used by the user. " +
              "Keep answers friendly and concise.\n\n" +
              String(prompt).slice(0, 4000)
          }]
        }],
        generationConfig: {
          temperature: 0.7,
          maxOutputTokens: 700
        }
      }),
      signal: controller.signal
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      const message = data.error?.message || "Gemini API request failed.";
      throw new Error(`Gemini HTTP ${response.status}: ${message}`);
    }

    const answer = data.candidates?.[0]?.content?.parts
      ?.map(part => part.text || "")
      .join("")
      .trim();

    if (!answer) {
      throw new Error("Gemini returned an empty response.");
    }

    aiError = "";
    return answer;

  } catch (error) {
    aiError = error.name === "AbortError"
      ? "Gemini request timed out."
      : error.message;

    throw error;

  } finally {
    clearTimeout(timeout);
  }
}

// TELEGRAM BOT
function createBot() {
  const instance = new Telegraf(BOT_TOKEN);

  instance.start(async ctx => {
    await ctx.reply(
      "Welcome to MH Automation Bot! 🚀\n\n" +
      "I am MH AI Assistant.\n\n" +
      "Send /help to see available commands."
    );
  });

  instance.help(async ctx => {
    await ctx.reply(
      "🤖 MH Automation Commands\n\n" +
      "/start - Start bot\n" +
      "/help - Show help\n" +
      "/status - Check bot status\n\n" +
      "AI Auto Reply is available when enabled."
    );
  });

  instance.command("status", async ctx => {
    await ctx.reply(
      "MH Telegram Automation\n\n" +
      "Bot: Online\n" +
      "AI: " + (GEMINI_API_KEY ? "Configured" : "Not configured") +
      "\nAuto Reply: " + (AUTO_REPLY ? "ON" : "OFF")
    );
  });

  instance.on("text", async ctx => {
    const message = ctx.message.text || "";

    if (message.startsWith("/")) return;
    if (!AUTO_REPLY || !GEMINI_API_KEY) return;

    const isPrivate = ctx.chat.type === "private";

    const mentioned =
      BOT_USERNAME &&
      message.toLowerCase().includes(
        "@" + BOT_USERNAME.toLowerCase()
      );

    const repliedToBot =
      ctx.message.reply_to_message?.from?.id === botInfo?.id;

    // In groups, only reply when directly addressed.
    if (!isPrivate && !mentioned && !repliedToBot) return;

    try {
      const answer = await askGemini(message);

      await ctx.reply(answer, {
        reply_to_message_id: ctx.message.message_id
      });

      messagesHandled++;

    } catch (error) {
      console.error("AI reply error:", error.message);

      if (isPrivate) {
        await ctx.reply(
          "Sorry! MH AI is temporarily unavailable. Please try again later."
        ).catch(() => {});
      }
    }
  });

  instance.catch(error => {
    console.error("Telegram update error:", error.message);
  });

  return instance;
}

// START BOT WITH RECONNECTION
async function startBot() {
  if (!BOT_TOKEN) {
    botError = "BOT_TOKEN is missing.";
    console.error(botError);
    return;
  }

  while (true) {
    try {
      retryCount++;

      console.log("Starting Telegram bot. Attempt:", retryCount);

      bot = createBot();

      await bot.launch();

      botInfo = await bot.telegram.getMe();
      botOnline = true;
      botError = "";
      retryCount = 0;

      console.log("Telegram bot connected:", botInfo.username);

      return;

    } catch (error) {
      botOnline = false;
      botInfo = null;

      botError = error.message || "Telegram connection failed.";

      console.error("Telegram connection error:", botError);

      if (bot) {
        try {
          bot.stop("CONNECTION_RETRY");
        } catch (_) {}
      }

      bot = null;

      const delay = Math.min(
        5000 * Math.pow(2, Math.min(retryCount - 1, 5)),
        60000
      );

      console.log("Retrying Telegram connection in", delay, "ms");

      await sleep(delay);
    }
  }
}

// HEALTH CHECK
app.get("/health", (req, res) => {
  res.json({
    ok: true,
    service: "MH TELEGRAM AUTOMATION"
  });
});

// DASHBOARD STATUS
app.get("/api/status", requireAdmin, (req, res) => {
  res.json({
    service: "MH TELEGRAM AUTOMATION",

    botConfigured: Boolean(BOT_TOKEN),
    botOnline,
    botUsername: botInfo?.username || null,
    botError,

    autoReply: AUTO_REPLY,

    aiConfigured: Boolean(GEMINI_API_KEY),
    aiModel: GEMINI_MODEL,
    aiError,

    personalAccount: "not_connected",

    messagesHandled,

    retryCount,

    uptimeSeconds: Math.floor(
      (Date.now() - startedAt) / 1000
    )
  });
});

// TEST AI
app.post("/api/test-ai", requireAdmin, async (req, res) => {
  try {
    if (!GEMINI_API_KEY) {
      return res.status(400).json({
        error: "Add GEMINI_API_KEY in Render Environment."
      });
    }

    const prompt = String(
      req.body?.prompt || "Say hello in Bangla."
    ).slice(0, 500);

    const answer = await askGemini(prompt);

    res.json({
      success: true,
      model: GEMINI_MODEL,
      answer
    });

  } catch (error) {
    console.error("AI test failed:", error.message);

    res.status(500).json({
      error: error.message
    });
  }
});

// GLOBAL ERROR HANDLER
app.use((error, req, res, next) => {
  console.error("Server error:", error.message);

  if (res.headersSent) return next(error);

  res.status(500).json({
    error: "Internal server error."
  });
});

// START SERVER
app.listen(PORT, () => {
  console.log("MH Dashboard running on port", PORT);

  startBot().catch(error => {
    console.error("Bot startup error:", error.message);
  });
});
