/**
 * NDTech — Script kiểm thử web tự động siêu tiết kiệm token cho GPT (OpenAI)
 *
 * Cách chạy:
 *   node scripts/gpt-web-test.mjs
 *
 * Cơ chế tiết kiệm token:
 *   1. Toàn bộ kiểm thử API, ảnh, giá, chatbot Em Thảo và Frontend chạy cục bộ (0 token).
 *   2. Chỉ nén các phát hiện quan trọng (~600–900 token) gửi sang OpenAI API (`gpt-4o-mini`).
 *   3. Nếu chưa điền OPENAI_API_KEY trong backend/.env, script vẫn chạy test cục bộ và xuất
 *      sẵn file `scripts/gpt-test-prompt.txt` siêu gọn để dán trực tiếp vào ChatGPT miễn phí.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const envPath = path.join(rootDir, 'backend', '.env');
const promptOutPath = path.join(__dirname, 'gpt-test-prompt.txt');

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

const BACKEND_URL = process.env.TEST_BACKEND_URL || 'http://localhost:5000';
const FRONTEND_URL = process.env.TEST_FRONTEND_URL || 'http://localhost:5173';
const OPENAI_API_KEY = (process.env.OPENAI_API_KEY || '').trim();
const OPENAI_MODEL = (process.env.OPENAI_MODEL || 'gpt-4o-mini').trim();

async function timedFetch(url, options = {}) {
  const start = Date.now();
  try {
    const res = await fetch(url, options);
    const ms = Date.now() - start;
    const contentType = res.headers.get('content-type') || '';
    const body = contentType.includes('application/json')
      ? await res.json().catch(() => null)
      : await res.text().catch(() => '');
    return { ok: res.ok, status: res.status, ms, body };
  } catch (err) {
    return { ok: false, status: 0, ms: Date.now() - start, error: err.message };
  }
}

async function runLocalSuite() {
  const checks = [];
  const anomalies = [];

  // 1. Frontend page check
  const fe = await timedFetch(FRONTEND_URL);
  const feHasNDTech = typeof fe.body === 'string' && fe.body.includes('NDTech');
  checks.push({
    id: 'frontend_root',
    pass: fe.ok && feHasNDTech,
    status: fe.status,
    ms: fe.ms,
    note: feHasNDTech ? 'Title NDTech OK' : 'Thiếu tiêu đề NDTech',
  });

  // 2. Backend health check
  const health = await timedFetch(`${BACKEND_URL}/api/health`);
  checks.push({
    id: 'api_health',
    pass: health.ok && health.body?.database === 'connected',
    status: health.status,
    ms: health.ms,
    db: health.body?.database || 'unknown',
  });

  // 3. Categories
  const cats = await timedFetch(`${BACKEND_URL}/api/categories`);
  const catList = cats.body?.categories || [];
  checks.push({
    id: 'api_categories',
    pass: cats.ok && catList.length > 0,
    status: cats.status,
    count: catList.length,
  });

  // 4. Products + price/image integrity
  const prods = await timedFetch(`${BACKEND_URL}/api/products?category=all&sort=newest`);
  const prodList = prods.body?.products || [];
  let brokenImages = 0;
  let badPricing = 0;

  for (const p of prodList) {
    if (p.original_price && Number(p.original_price) < Number(p.price)) {
      badPricing++;
      anomalies.push(`Giá gốc < giá bán: #${p.id} ${p.name}`);
    }
    const imgUrl = String(p.image_url || '');
    const fullImgUrl = imgUrl.startsWith('http')
      ? imgUrl
      : imgUrl.startsWith('/api/')
        ? `${BACKEND_URL}${imgUrl}`
        : `${FRONTEND_URL}${imgUrl}`;
    const imgRes = await timedFetch(fullImgUrl, { method: 'HEAD' });
    if (!imgRes.ok) {
      brokenImages++;
      anomalies.push(`Ảnh lỗi (${imgRes.status}): #${p.id} ${imgUrl}`);
    }
  }

  checks.push({
    id: 'api_products_integrity',
    pass: prods.ok && prodList.length > 0 && brokenImages === 0 && badPricing === 0,
    status: prods.status,
    count: prodList.length,
    brokenImages,
    badPricing,
  });

  // 5. Search & sort check
  const searchRes = await timedFetch(`${BACKEND_URL}/api/products?search=iPhone&sort=price_asc`);
  const searchItems = searchRes.body?.products || [];
  const sortedAsc = searchItems.every(
    (item, i) => i === 0 || Number(item.price) >= Number(searchItems[i - 1].price)
  );
  checks.push({
    id: 'api_search_sort',
    pass: searchRes.ok && searchItems.length > 0 && sortedAsc,
    count: searchItems.length,
    sortedAsc,
  });

  // 6. Auth negative test (sai mật khẩu phải trả 401)
  const badLogin = await timedFetch(`${BACKEND_URL}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'khach@auratech.vn', password: 'WrongPassword123' }),
  });
  checks.push({
    id: 'auth_reject_bad_password',
    pass: badLogin.status === 401 || badLogin.status === 400,
    status: badLogin.status,
  });

  // 6b. Order security test (chưa đăng nhập không được đặt hàng -> phải trả 401)
  const guestOrder = await timedFetch(`${BACKEND_URL}/api/orders`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      customer_name: 'Khach Chua Dang Nhap',
      customer_phone: '0901234567',
      shipping_address: 'Quan 1, TP.HCM',
      items: [{ product_id: prodList[0]?.id || 25, quantity: 1 }],
    }),
  });
  checks.push({
    id: 'order_reject_unauthenticated',
    pass: guestOrder.status === 401,
    status: guestOrder.status,
  });

  // 6c. Admin security tests (chưa đăng nhập không được gọi /api/admin/customers -> 401)
  const adminCustNoAuth = await timedFetch(`${BACKEND_URL}/api/admin/customers`);
  checks.push({
    id: 'admin_customers_reject_unauth',
    pass: adminCustNoAuth.status === 401,
    status: adminCustNoAuth.status,
  });

  const adminExportNoAuth = await timedFetch(`${BACKEND_URL}/api/admin/customers/export`);
  checks.push({
    id: 'admin_export_reject_unauth',
    pass: adminExportNoAuth.status === 401,
    status: adminExportNoAuth.status,
  });

  // 7. Chatbot Em Thảo — Status
  const chatStatus = await timedFetch(`${BACKEND_URL}/api/chat/status`);
  checks.push({
    id: 'chat_status',
    pass: chatStatus.ok,
    provider: chatStatus.body?.provider,
    model: chatStatus.body?.model,
  });

  // 8. Chatbot Em Thảo — Validation (rỗng phải trả 400)
  const chatEmpty = await timedFetch(`${BACKEND_URL}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: '', needs: {} }),
  });
  checks.push({
    id: 'chat_reject_empty',
    pass: chatEmpty.status === 400,
    status: chatEmpty.status,
  });

  // 9. Chatbot Em Thảo — Phần 1 (Chọn nhu cầu nhanh: Học tập + Laptop + 15-25tr)
  const laptopCat = catList.find((c) => /laptop/i.test(c.name));
  const chatPart1 = await timedFetch(`${BACKEND_URL}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message: '',
      needs: { purpose: 'office', category_id: laptopCat ? String(laptopCat.id) : 'all', budget: '15_25' },
    }),
  });
  const p1Products = chatPart1.body?.products || [];
  const p1Polite = /dạ|em thảo|anh\/chị/i.test(chatPart1.body?.reply || '');
  const p1OverBudget = p1Products.filter((p) => Number(p.price) > 25_000_000).map((p) => `${p.name} (${p.price})`);
  if (p1OverBudget.length) {
    anomalies.push(`Em Thảo Phần 1 (15-25tr) gợi ý máy hơi vượt trần: ${p1OverBudget.join(', ')}`);
  }
  checks.push({
    id: 'chat_part1_needs',
    pass: chatPart1.ok && p1Products.length > 0 && p1Polite,
    status: chatPart1.status,
    ms: chatPart1.ms,
    polite: p1Polite,
    suggested: p1Products.map((p) => ({ id: p.id, name: p.name, price: p.price })),
  });

  // 10. Chatbot Em Thảo — Phần 2 (Nhập nhu cầu tự do: tai nghe chống ồn dưới 7tr)
  const chatPart2 = await timedFetch(`${BACKEND_URL}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message: 'em ơi tìm giúp anh tai nghe chống ồn dưới 7 triệu',
      needs: {},
    }),
  });
  const p2Products = chatPart2.body?.products || [];
  const p2Polite = /dạ|em thảo|anh\/chị/i.test(chatPart2.body?.reply || '');
  const p2AllUnder7M = p2Products.every((p) => Number(p.price) <= 7_000_000);
  if (!p2AllUnder7M) {
    anomalies.push('Em Thảo Phần 2 có sản phẩm vượt quá 7 triệu');
  }
  checks.push({
    id: 'chat_part2_freetext',
    pass: chatPart2.ok && p2Products.length > 0 && p2Polite && p2AllUnder7M,
    status: chatPart2.status,
    ms: chatPart2.ms,
    polite: p2Polite,
    allUnder7M: p2AllUnder7M,
    suggested: p2Products.map((p) => ({ id: p.id, name: p.name, price: p.price })),
  });

  // 11. Chatbot Em Thảo — Ca biên (ngân sách quá thấp: laptop dưới 2 triệu)
  const chatEdge = await timedFetch(`${BACKEND_URL}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message: 'tìm laptop chơi game dưới 2 triệu',
      needs: {},
    }),
  });
  checks.push({
    id: 'chat_edge_low_budget',
    pass: chatEdge.ok && typeof chatEdge.body?.reply === 'string' && chatEdge.body.reply.length > 20,
    status: chatEdge.status,
    replyPreview: String(chatEdge.body?.reply || '').slice(0, 140),
  });

  const passed = checks.filter((c) => c.pass).length;
  return {
    app: 'NDTech Store (React + Express + MySQL + Chatbot Em Thảo)',
    testedAt: new Date().toISOString(),
    summary: { passed, total: checks.length, failed: checks.length - passed },
    anomalies,
    checks,
  };
}

function buildCompactPrompt(report) {
  return `Bạn là QA Engineer. Đánh giá ngắn gọn kết quả test web NDTech sau (trả lời tiếng Việt, tối đa 180 từ, chỉ nêu: 1) Đánh giá tổng quan, 2) Lỗi/điểm yếu cần sửa theo thứ tự ưu tiên, 3) 2 test case nên kiểm tra thêm):

${JSON.stringify(report)}`;
}

async function askOpenAI(promptText) {
  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${OPENAI_API_KEY}`,
    },
    body: JSON.stringify({
      model: OPENAI_MODEL,
      messages: [
        { role: 'system', content: 'Bạn là kỹ sư QA web thực tế, trả lời súc tích, không dài dòng.' },
        { role: 'user', content: promptText },
      ],
      temperature: 0.2,
      max_tokens: 500,
    }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error?.message || `OpenAI HTTP ${res.status}`);
  }
  return {
    model: data.model,
    usage: data.usage,
    review: data.choices?.[0]?.message?.content?.trim() || '',
  };
}

async function main() {
  console.log('=== [1/2] Chạy kiểm thử tự động NDTech cục bộ (0 token) ===');
  const report = await runLocalSuite();
  console.log(`Kết quả cục bộ: ${report.summary.passed}/${report.summary.total} PASS`);
  if (report.anomalies.length) {
    console.log('Phát hiện cần chú ý:');
    for (const a of report.anomalies) console.log(`  - ${a}`);
  }

  const compactPrompt = buildCompactPrompt(report);
  fs.writeFileSync(promptOutPath, compactPrompt, 'utf8');
  const estTokens = Math.ceil(compactPrompt.length / 3.5);
  console.log(`\nĐã xuất gói prompt siêu gọn (~${estTokens} token): ${promptOutPath}`);

  if (!OPENAI_API_KEY) {
    console.log('\n=== [2/2] Chưa có OPENAI_API_KEY trong backend/.env ===');
    console.log('Cách 1 (tốn ~0.0005$/lần): Điền OPENAI_API_KEY=... vào backend/.env rồi chạy lại:');
    console.log('   node scripts/gpt-web-test.mjs');
    console.log('Cách 2 (0 đồng): Mở file scripts/gpt-test-prompt.txt và dán thẳng vào ChatGPT.');
    return;
  }

  console.log(`\n=== [2/2] Gửi bản tóm tắt sang OpenAI (${OPENAI_MODEL}) ===`);
  const gpt = await askOpenAI(compactPrompt);
  console.log(`\n--- Đánh giá từ ${gpt.model} ---`);
  console.log(gpt.review);
  if (gpt.usage) {
    console.log(
      `\n[Token đã dùng] prompt: ${gpt.usage.prompt_tokens}, completion: ${gpt.usage.completion_tokens}, tổng: ${gpt.usage.total_tokens}`
    );
  }
}

main().catch((err) => {
  console.error('[Test Error]', err.message);
  process.exit(1);
});
