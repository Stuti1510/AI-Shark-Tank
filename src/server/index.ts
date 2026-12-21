import { existsSync } from 'node:fs';
import { createApp } from './app';

if (existsSync('.env')) process.loadEnvFile('.env');
const e = process.env;
const port = Number(e.PORT ?? 8787);

createApp({
  publicDir: 'dist/client',
  dbPath: e.DB_PATH ?? 'data/chum.db',
  llm: e.LLM_API_KEY ? { key: e.LLM_API_KEY, url: e.LLM_BASE_URL || 'https://api.groq.com/openai/v1', model: e.LLM_MODEL || 'openai/gpt-oss-120b' } : undefined,
  deepgramKey: e.DEEPGRAM_API_KEY || undefined,
}).listen(port, () => {
  console.log(`AI Shark Tank is open on http://localhost:${port}`);
  console.log(`  words: ${e.LLM_API_KEY ? e.LLM_MODEL || 'openai/gpt-oss-120b' : 'written lines (set LLM_API_KEY for a language model)'}`);
  console.log(`  voice: ${e.DEEPGRAM_API_KEY ? 'Deepgram' : "the browser's own (set DEEPGRAM_API_KEY for studio voices)"}`);
});
