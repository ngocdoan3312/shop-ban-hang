/**
 * NDTech — Bộ điều phối đa AI (AI Team Hub) cho Quản lý Antigravity
 * Hỗ trợ gọi nhân viên từ nhiều hãng: OpenAI (GPT), Anthropic (Claude), Google (Gemini)
 * Thiết kế tối ưu tiết kiệm token: giới hạn ngữ cảnh đầu vào & max_tokens đầu ra.
 *
 * Cách dùng:
 *   node scripts/ai-team.mjs status
 *   node scripts/ai-team.mjs ask --model gpt --role qa --prompt "Kiểm tra logic..." --file backend/src/routes/chat.routes.js
 *   node scripts/ai-team.mjs ask --model claude --role architect --prompt "Đề xuất tối ưu..."
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const envPath = path.join(rootDir, 'backend', '.env');
const fallbackPromptPath = path.join(__dirname, 'ai-team-prompt.txt');

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return;
  const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim().replace(/^['"]|['"]$/g, '');
    if (key && !(key in process.env)) {
      process.env[key] = val;
    }
  }
}

loadEnvFile(envPath);

const ROLE_PROMPTS = {
  qa: 'Bạn là nhân viên QA/Bảo mật. Trả lời tiếng Việt cực kỳ súc tích, chỉ liệt kê lỗi thực tế và cách sửa ngắn gọn.',
  architect: 'Bạn là kiến trúc sư phần mềm. Trả lời tiếng Việt ngắn gọn, tập trung vào điểm nghẽn và phương án tối ưu.',
  copywriter: 'Bạn là chuyên viên nội dung bán hàng công nghệ cao cấp. Viết tiếng Việt tự nhiên, tinh tế, súc tích.',
  general: 'Bạn là trợ lý kỹ thuật. Trả lời tiếng Việt chính xác, ngắn gọn, đi thẳng vào trọng tâm.',
};

function parseArgs(argv) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token.startsWith('--')) {
      const key = token.slice(2);
      const next = argv[i + 1];
      if (next && !next.startsWith('--')) {
        args[key] = next;
        i++;
      } else {
        args[key] = true;
      }
    } else {
      args._.push(token);
    }
  }
  return args;
}

function getStatus() {
  const openaiKey = (process.env.OPENAI_API_KEY || '').trim();
  const anthropicKey = (process.env.ANTHROPIC_API_KEY || '').trim();
  const geminiKey = (process.env.GEMINI_API_KEY || '').trim();

  return {
    manager: 'Antigravity (Quản lý)',
    employees: [
      {
        id: 'gpt',
        provider: 'OpenAI',
        model: (process.env.OPENAI_MODEL || 'gpt-4o-mini').trim(),
        ready: Boolean(openaiKey),
        envKey: 'OPENAI_API_KEY',
      },
      {
        id: 'claude',
        provider: 'Anthropic',
        model: (process.env.ANTHROPIC_MODEL || 'claude-3-5-haiku-latest').trim(),
        ready: Boolean(anthropicKey),
        envKey: 'ANTHROPIC_API_KEY',
      },
      {
        id: 'gemini',
        provider: 'Google',
        model: (process.env.GEMINI_MODEL || 'gemini-2.5-flash').trim(),
        ready: Boolean(geminiKey),
        envKey: 'GEMINI_API_KEY',
      },
    ],
  };
}

async function callOpenAI(systemPrompt, userPrompt, maxTokens) {
  const apiKey = (process.env.OPENAI_API_KEY || '').trim();
  if (!apiKey) return { missingKey: 'OPENAI_API_KEY' };
  const model = (process.env.OPENAI_MODEL || 'gpt-4o-mini').trim();

  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({
      model,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
      temperature: 0.2,
      max_tokens: maxTokens,
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error?.message || `OpenAI HTTP ${res.status}`);
  return {
    model: data.model || model,
    text: data.choices?.[0]?.message?.content?.trim() || '',
    usage: data.usage || null,
  };
}

async function callClaude(systemPrompt, userPrompt, maxTokens) {
  const apiKey = (process.env.ANTHROPIC_API_KEY || '').trim();
  if (!apiKey) return { missingKey: 'ANTHROPIC_API_KEY' };
  const model = (process.env.ANTHROPIC_MODEL || 'claude-3-5-haiku-latest').trim();

  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model,
      max_tokens: maxTokens,
      system: systemPrompt,
      messages: [{ role: 'user', content: userPrompt }],
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error?.message || `Anthropic HTTP ${res.status}`);
  const text = (data.content || []).map((c) => c.text || '').join('\n').trim();
  return { model: data.model || model, text, usage: data.usage || null };
}

async function callGemini(systemPrompt, userPrompt, maxTokens) {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) return { missingKey: 'GEMINI_API_KEY' };
  const model = (process.env.GEMINI_MODEL || 'gemini-2.5-flash').trim();
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemPrompt }] },
      contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
      generationConfig: { temperature: 0.25, maxOutputTokens: maxTokens },
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error?.message || `Gemini HTTP ${res.status}`);
  const text =
    data?.candidates?.[0]?.content?.parts
      ?.map((p) => p.text || '')
      .join('')
      .trim() || '';
  return { model, text, usage: data.usageMetadata || null };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const cmd = args._[0] || 'status';

  if (cmd === 'status') {
    const status = getStatus();
    console.log('=== ĐỘI NGŨ ĐA AI (NDTech AI Hub) ===');
    console.log(`Quản lý: ${status.manager}`);
    for (const emp of status.employees) {
      console.log(
        `- [${emp.id}] ${emp.provider} (${emp.model}): ${emp.ready ? 'SẴN SÀNG' : `Chưa có ${emp.envKey} trong backend/.env`}`
      );
    }
    return;
  }

  if (cmd === 'ask') {
    const modelTarget = String(args.model || 'gpt').toLowerCase();
    const role = String(args.role || 'general').toLowerCase();
    const maxTokens = Math.min(1200, Math.max(150, Number(args.maxTokens || 500)));
    const systemPrompt = ROLE_PROMPTS[role] || ROLE_PROMPTS.general;

    let userPrompt = String(args.prompt || '').trim();
    if (args.file) {
      const targetPath = path.isAbsolute(args.file) ? args.file : path.join(rootDir, args.file);
      if (!fs.existsSync(targetPath)) {
        throw new Error(`Không tìm thấy file: ${args.file}`);
      }
      const raw = fs.readFileSync(targetPath, 'utf8');
      const clipped = raw.length > 6000 ? `${raw.slice(0, 6000)}\n... [đã cắt bớt để tiết kiệm token]` : raw;
      userPrompt += `\n\n--- FILE: ${args.file} ---\n${clipped}`;
    }

    if (!userPrompt) {
      throw new Error('Thiếu --prompt hoặc --file để gửi cho nhân viên AI.');
    }

    let result;
    if (modelTarget === 'gpt' || modelTarget === 'openai') {
      result = await callOpenAI(systemPrompt, userPrompt, maxTokens);
    } else if (modelTarget === 'claude' || modelTarget === 'anthropic') {
      result = await callClaude(systemPrompt, userPrompt, maxTokens);
    } else if (modelTarget === 'gemini') {
      result = await callGemini(systemPrompt, userPrompt, maxTokens);
    } else {
      throw new Error(`Model "${modelTarget}" chưa hỗ trợ. Chọn: gpt | claude | gemini`);
    }

    if (result.missingKey) {
      fs.writeFileSync(fallbackPromptPath, `[SYSTEM]\n${systemPrompt}\n\n[USER]\n${userPrompt}`, 'utf8');
      console.log(`Chưa có ${result.missingKey} trong backend/.env.`);
      console.log(`Đã xuất prompt gọn ra: ${fallbackPromptPath}`);
      return;
    }

    console.log(`=== Phản hồi từ ${result.model} (vai: ${role}) ===`);
    console.log(result.text);
    if (result.usage) {
      console.log('\n[Token usage]', JSON.stringify(result.usage));
    }
    return;
  }

  throw new Error(`Lệnh không hợp lệ: ${cmd}. Dùng "status" hoặc "ask".`);
}

main().catch((err) => {
  console.error('[AI Team Error]', err.message);
  process.exit(1);
});
