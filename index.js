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

async function sendBoost() {
  try {
    const channel = await client.channels.fetch(CHANNEL_ID);
    const { q, a } = await getQuote();
    await channel.send(`🚀 **Daily Boost:** "${q}" — *${a}*`);
    console.log(`Sent: "${q}" — ${a}`);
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

// Log why a login stalls (bad token, Discord rate limits on the host's IP).
client.on('error', (e) => console.error('Discord error:', e.message));
client.on('warn', (m) => console.warn('Discord warning:', m));
client.on('debug', (m) => {
  if (!/heartbeat/i.test(m)) console.log('[discord]', m);
});

// Check whether this host can reach Discord at all, and what Discord answers.
async function checkDiscordReachable() {
  try {
    const res = await fetch('https://discord.com/api/v10/gateway', { signal: AbortSignal.timeout(15000) });
    const body = (await res.text()).slice(0, 200).replace(/\s+/g, ' ');
    console.log(
      `Discord check: HTTP ${res.status}, retry-after=${res.headers.get('retry-after')}, ` +
        `scope=${res.headers.get('x-ratelimit-scope')}, body=${body}`,
    );
  } catch (e) {
    console.error('Discord check failed (no answer):', e.cause?.code || e.name, e.message);
  }
}
checkDiscordReachable();
client.rest.on('rateLimited', (info) =>
  console.warn(`Rate limited on ${info.route} for ${info.timeToReset} ms (global: ${info.global})`),
);

console.log('Logging in to Discord...');
client.login(DISCORD_TOKEN).catch((e) => {
  console.error('Login failed:', e.message);
  process.exit(1);
});

// If Discord never says we're ready, exit so Render restarts the service.
setTimeout(() => {
  if (!client.isReady()) {
    console.error('Still not connected to Discord after 2 minutes. Exiting so Render restarts Pepe.');
    process.exit(1);
  }
}, 2 * 60 * 1000);

// Health check for Render and UptimeRobot (answers GET and HEAD).
http
  .createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end(client.isReady() ? 'Pepe is awake' : 'Pepe is starting');
  })
  .listen(PORT, () => console.log(`Health check on port ${PORT}`));
