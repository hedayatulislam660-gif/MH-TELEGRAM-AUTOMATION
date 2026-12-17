# MH Telegram Automation

A Render-ready Node.js dashboard and Telegram Bot API starter.

## Features
- Premium black/purple dashboard
- Telegram bot `/start`, `/help`, `/status`
- Optional Gemini AI replies in private chats
- In groups, AI replies only when the bot is mentioned or directly replied to
- Admin-key-protected dashboard API
- Render health check

## Deploy from a phone
1. Create a GitHub repository named `mh-telegram-automation`.
2. Upload all project files and the `public` folder.
3. In Render, create **New + → Web Service** and connect the repository.
4. Build command: `npm install`
5. Start command: `npm start`
6. Add environment variables in Render:
   - `ADMIN_KEY`: create a long random password
   - `BOT_TOKEN`: your BotFather token
   - `BOT_USERNAME`: your bot username without `@`
   - `GEMINI_API_KEY`: optional, for AI replies
   - `AUTO_REPLY`: `true` or `false`
7. Deploy and open the Render URL. Enter the same `ADMIN_KEY` in the dashboard.

## Important
- Never commit `.env`, bot tokens, API hashes, passwords, or Telegram session strings to GitHub.
- This starter controls the bot through the official Telegram Bot API.
- The Personal Account card is intentionally shown as **Not connected**. Personal-account MTProto automation needs a separate user-authorized login/session flow; do not paste login codes or session strings into the dashboard or share them with anyone.
- Use automation only in chats and groups where you have permission. Avoid unsolicited bulk messages.
