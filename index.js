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

client.login(DISCORD_TOKEN);

// Health check for Render and UptimeRobot (answers GET and HEAD).
http
  .createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end(client.isReady() ? 'Pepe is awake' : 'Pepe is starting');
  })
  .listen(PORT, () => console.log(`Health check on port ${PORT}`));
