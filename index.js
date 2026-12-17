import 'dotenv/config';
import http from 'node:http';
import { Client, GatewayIntentBits } from 'discord.js';

const { DISCORD_TOKEN, CHANNEL_ID } = process.env;
const PORT = process.env.PORT || 3000;
const EVERY_MINUTES = Number(process.env.EVERY_MINUTES || 5);

if (!DISCORD_TOKEN || !CHANNEL_ID) {
  console.error('Missing DISCORD_TOKEN or CHANNEL_ID.');
  process.exit(1);
}

// Pepe only sends messages, so the Guilds intent is enough.
const client = new Client({ intents: [GatewayIntentBits.Guilds] });

async function getQuote() {
  const res = await fetch('https://zenquotes.io/api/random');
  if (!res.ok) throw new Error(`ZenQuotes answered ${res.status}`);
  const [quote] = await res.json();
  if (!quote?.q) throw new Error('ZenQuotes returned no quote');
  return quote;
}

// Free Google Translate endpoint (no key needed). If it fails, Pepe posts English only.
async function toSpanish(text) {
  const params = new URLSearchParams({ client: 'gtx', sl: 'en', tl: 'es', dt: 't', q: text });
  const res = await fetch(`https://translate.googleapis.com/translate_a/single?${params}`, {
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) throw new Error(`Translator answered ${res.status}`);
  const data = await res.json();
  const spanish = data?.[0]?.map((part) => part[0]).join('').trim();
  if (!spanish) throw new Error('Translator returned no text');
  return spanish;
}

async function sendBoost() {
  try {
    const channel = await client.channels.fetch(CHANNEL_ID);
    const { q, a } = await getQuote();
    let message = `🚀 **Daily Boost:** "${q}" — *${a}*`;
    try {
      message += `\n🇪🇸 "${await toSpanish(q)}"`;
    } catch (error) {
      console.error('Translation failed, sending English only:', error.message);
    }
    await channel.send(message);
    console.log(`Sent: ${message}`);
  } catch (error) {
    // Log and keep running; the next round will try again.
    console.error('Could not send the boost:', error.message);
  }
}

client.once('clientReady', (c) => {
  console.log(`${c.user.tag} is online. Posting every ${EVERY_MINUTES} minutes.`);
  sendBoost();
  setInterval(sendBoost, EVERY_MINUTES * 60 * 1000);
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
