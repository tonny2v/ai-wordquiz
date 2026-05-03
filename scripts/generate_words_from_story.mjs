#!/usr/bin/env node

import fs from 'node:fs';
import path from 'node:path';

function parseArgs(argv) {
  const args = {};
  for (let i = 2; i < argv.length; i += 1) {
    const token = argv[i];
    if (!token.startsWith('--')) continue;
    const key = token.slice(2);
    const next = argv[i + 1];
    if (!next || next.startsWith('--')) {
      args[key] = true;
    } else {
      args[key] = next;
      i += 1;
    }
  }
  return args;
}

function loadDotEnv(filePath) {
  if (!fs.existsSync(filePath)) return {};
  const content = fs.readFileSync(filePath, 'utf8');
  const out = {};
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    out[key] = value;
  }
  return out;
}

function must(value, message) {
  if (!value) {
    throw new Error(message);
  }
  return value;
}

function stripCodeFence(text) {
  const trimmed = String(text || '').trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fenced ? fenced[1] : trimmed;
}

function normalizeWords(words, collectionName) {
  return (Array.isArray(words) ? words : [])
    .map((item) => ({
      word: String(item.word || '').trim(),
      meaning: String(item.meaning || '').trim(),
      phonetic: String(item.phonetic || '').trim(),
      example: String(item.example || '').trim(),
      translation: String(item.translation || '').trim(),
      partOfSpeech: String(item.partOfSpeech || '').trim(),
      difficulty: Number(item.difficulty || 1),
      category: String(item.category || collectionName).trim(),
      isActive: item.isActive !== false
    }))
    .filter((item) => item.word && item.meaning);
}

async function main() {
  const args = parseArgs(process.argv);
  const cwd = process.cwd();
  const envFile = args.env ? path.resolve(cwd, String(args.env)) : path.resolve(cwd, '.env');
  const dotenv = loadDotEnv(envFile);

  const apiKey = process.env.BAILIAN_OPENAI_API_KEY || dotenv.BAILIAN_OPENAI_API_KEY;
  const baseUrl =
    process.env.BAILIAN_OPENAI_BASE_URL ||
    dotenv.BAILIAN_OPENAI_BASE_URL ||
    'https://dashscope.aliyuncs.com/compatible-mode/v1';

  must(apiKey, 'Missing BAILIAN_OPENAI_API_KEY. Put it in .env or export it in shell.');

  const collectionName = String(args.collection || 'story-vocab').trim();
  const model = String(args.model || 'qwen-plus').trim();
  const wordCount = Math.max(5, Math.min(100, Number(args.count || 30)));

  let story = '';
  if (args.input) {
    story = fs.readFileSync(path.resolve(cwd, String(args.input)), 'utf8');
  } else if (args.story) {
    story = String(args.story);
  } else {
    throw new Error('Provide story text with --story "..." or --input <file>.');
  }

  const systemPrompt =
    'You are an English vocabulary extraction assistant. ' +
    'Return only JSON with no markdown.';

  const userPrompt = [
    `Extract ${wordCount} useful English words/phrases from the story below for learners.`,
    'Return strictly this JSON object format:',
    '{"collections":[{"collectionName":"<name>","words":[{"word":"","meaning":"","phonetic":"","example":"","translation":"","partOfSpeech":"","difficulty":1,"category":"","isActive":true}]}]}',
    'Rules:',
    '- Use concise Chinese for meaning and translation.',
    '- Keep difficulty 1-5.',
    '- No duplicates.',
    '- collectionName must be exactly: ' + collectionName,
    '',
    'Story:',
    story
  ].join('\n');

  const url = `${baseUrl.replace(/\/+$/, '')}/chat/completions`;
  const resp = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`
    },
    body: JSON.stringify({
      model,
      temperature: 0.4,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt }
      ]
    })
  });

  if (!resp.ok) {
    const errText = await resp.text();
    throw new Error(`Qwen API request failed (${resp.status}): ${errText.slice(0, 500)}`);
  }

  const data = await resp.json();
  const content = data?.choices?.[0]?.message?.content;
  must(content, 'Qwen API response missing choices[0].message.content');

  const parsed = JSON.parse(stripCodeFence(content));
  const collections = Array.isArray(parsed.collections) ? parsed.collections : [];
  const first = collections[0] || { collectionName, words: [] };
  const words = normalizeWords(first.words, collectionName);

  const output = {
    collections: [
      {
        collectionName,
        words
      }
    ]
  };

  process.stdout.write(`${JSON.stringify(output, null, 2)}\n`);
}

main().catch((err) => {
  console.error(`[generate_words_from_story] ${err.message}`);
  process.exit(1);
});

