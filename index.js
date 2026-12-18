import 'dotenv/config';
import http from 'node:http';
import { Client, GatewayIntentBits } from 'discord.js';
import { readFileSync } from 'node:fs';
import cron from 'node-cron';

const { DISCORD_TOKEN, CHANNEL_ID } = process.env;
const PORT = process.env.PORT || 3000;
// Optional repeating posts for testing (e.g. EVERY_MINUTES=5). Off by default.
const EVERY_MINUTES = Number(process.env.EVERY_MINUTES ?? 0);
// Daily post time (24h, HH:MM) in Colombia time. Leave empty to turn it off.
const DAILY_TIME = process.env.DAILY_TIME ?? '08:00';
const TIMEZONE = process.env.TIMEZONE || 'America/Bogota';

if (!DISCORD_TOKEN || !CHANNEL_ID) {
  console.error('Missing DISCORD_TOKEN or CHANNEL_ID.');
  process.exit(1);
}

// Pepe only sends messages, so the Guilds intent is enough.
const client = new Client({ intents: [GatewayIntentBits.Guilds] });

// 365 quotes in English and Spanish, stored in the repo. No API calls needed.
const QUOTES = JSON.parse(readFileSync(new URL('./quotes.json', import.meta.url), 'utf8'));
let deck = [];

// Shuffle all quotes and hand them out one by one, so none repeats until all are used.
function nextQuote() {
  if (deck.length === 0) {
    deck = [...QUOTES];
    for (let i = deck.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [deck[i], deck[j]] = [deck[j], deck[i]];
    }
  }
  return deck.pop();
}

async function sendBoost() {
  try {
    const channel = await client.channels.fetch(CHANNEL_ID);
    const { en, es, author, emoji } = nextQuote();
    const message = `🐸 **Daily Boost:** "${en}" ${emoji} — *${author}*\n🇪🇸 "${es}"`;
    await channel.send(message);
    console.log(`Sent: ${message} (${deck.length} left before reshuffle)`);
  } catch (error) {
    // Log and keep running; the next round will try again.
    console.error('Could not send the boost:', error.message);
  }
}

client.once('clientReady', (c) => {
  console.log(`${c.user.tag} is online.`);

  if (EVERY_MINUTES > 0) {
    console.log(`Posting every ${EVERY_MINUTES} minutes.`);
    sendBoost();
    setInterval(sendBoost, EVERY_MINUTES * 60 * 1000);
  }

  const daily = DAILY_TIME.match(/^(\d{1,2}):(\d{2})$/);
  if (daily) {
    const [, hour, minute] = daily;
    cron.schedule(`${Number(minute)} ${Number(hour)} * * *`, sendBoost, { timezone: TIMEZONE });
    console.log(`Daily post at ${DAILY_TIME} (${TIMEZONE}).`);
  }
});


client.on('error', (e) => console.error('Discord error:', e.message));
client.on('warn', (m) => console.warn('Discord warning:', m));

let status = 'Pepe is starting';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Ask Discord once whether this host is allowed in. Render's IPs are shared,
// so Discord sometimes blocks them for a while (HTTP 429 with retry-after).
// Returns how many seconds to wait, or 0 if we can log in now.
async function secondsToWait() {
  try {
    const res = await fetch('https://discord.com/api/v10/gateway', { signal: AbortSignal.timeout(15000) });
    if (res.status !== 429) return 0;
    return Number(res.headers.get('retry-after')) || 60;
  } catch (e) {
    console.error('Could not reach Discord:', e.cause?.code || e.message);
    return 60;
  }
}

async function start() {
  for (;;) {
    const wait = await secondsToWait();
    if (wait === 0) break;
    const minutes = Math.ceil(wait / 60);
    status = `Pepe is waiting: Discord is blocking this server for about ${minutes} more minutes`;
    console.warn(`Discord rate limit on this server's IP. Waiting ${minutes} minutes before trying again.`);
    // Wait the full time without retrying, so the block isn't extended.
    await sleep((wait + 15) * 1000);
  }
  status = 'Pepe is connecting';
  console.log('Logging in to Discord...');
  try {
    await client.login(DISCORD_TOKEN);
  } catch (e) {
    console.error('Login failed:', e.message);
    process.exit(1);
  }
}
start();

// Health check for Render and UptimeRobot (answers GET and HEAD).
http
  .createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end(client.isReady() ? 'Pepe is awake' : status);
  })
  .listen(PORT, () => console.log(`Health check on port ${PORT}`));
