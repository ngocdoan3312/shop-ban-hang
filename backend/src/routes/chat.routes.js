const express = require('express');
const { pool } = require('../config/db');

const router = express.Router();

const GEMINI_DEFAULT_MODEL = 'gemini-2.5-flash';

const PURPOSE_LABELS = {
  office: 'Học tập & làm việc văn phòng',
  gaming: 'Chơi game & đồ họa hiệu năng cao',
  photo: 'Chụp ảnh & quay phim sắc nét',
  audio: 'Nghe nhạc & chống ồn chủ động',
  fitness: 'Chạy bộ & theo dõi sức khỏe',
  workspace: 'Góc làm việc, màn hình & phụ kiện',
  gift: 'Mua làm quà tặng tinh tế',
};

const BUDGET_RANGES = {
  all: { label: 'Tất cả mức giá', min: 0, max: Infinity },
  under_5: { label: 'Dưới 5 triệu', min: 0, max: 5_000_000 },
  '5_15': { label: 'Từ 5 đến 15 triệu', min: 5_000_000, max: 15_000_000 },
  '15_25': { label: 'Từ 15 đến 25 triệu', min: 15_000_000, max: 25_000_000 },
  over_25: { label: 'Trên 25 triệu', min: 25_000_000, max: Infinity },
};

function formatVND(amount) {
  return new Intl.NumberFormat('vi-VN').format(Number(amount || 0)) + '₫';
}

function normalizeText(str = '') {
  return String(str)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/[^a-z0-9\s.,/-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function toPublicProduct(p) {
  return {
    id: p.id,
    name: p.name,
    category_id: p.category_id,
    category_name: p.category_name || '',
    price: Number(p.price),
    original_price: p.original_price ? Number(p.original_price) : null,
    in_stock: Number(p.stock) > 0,
    badge: p.badge || '',
    description: p.description || '',
    image_url: p.image_url || '/images/product-default.svg',
  };
}

function parseBudgetFromText(rawText = '') {
  // Giữ lại ký hiệu <, >, = để nhận diện chính xác <= X, >= X, < X, > X
  const budgetNorm = String(rawText)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/[^a-z0-9\s.,/~\-<>|=]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!budgetNorm) return null;

  // Loại bỏ các cụm giảm giá / trợ giá / lì xì để không nhầm thành ngân sách khách hàng
  const cleaned = budgetNorm
    .replace(
      /(?:giam|tro gia|li xi|bot|tiet kiem|ho tro)\s+(?:tu\s+\d+(?:[.,]\d+)?\s*(?:tr|trieu|cu|m)?\s*(?:-|den|toi|~)\s*)?(?:them|duoc|ngay|sau|den|toi|toi da)?\s*\d+(?:[.,]\d+)?\s*(?:tr|trieu|cu|m)(?![a-z0-9])/g,
      ' '
    )
    .replace(
      /(?:khuyen mai|uu dai|sale)\s+(?:den|toi|ngay|them)?\s*\d+(?:[.,]\d+)?\s*(?:tr|trieu|cu|m)(?![a-z0-9])/g,
      ' '
    )
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned) return null;

  // Khoảng giá: "15 - 25 trieu", "tu 10 den 20tr"
  const rangeMatch = cleaned.match(
    /(?:tu\s*)?(\d+(?:[.,]\d+)?)\s*(?:tr|trieu|cu|m)?\s*(?:-|den|toi|~)\s*(\d+(?:[.,]\d+)?)\s*(?:tr|trieu|cu|m)(?![a-z0-9])/
  );
  if (rangeMatch) {
    const a = parseFloat(rangeMatch[1].replace(',', '.')) * 1_000_000;
    const b = parseFloat(rangeMatch[2].replace(',', '.')) * 1_000_000;
    return { min: Math.min(a, b), max: Math.max(a, b), label: `${rangeMatch[1]}–${rangeMatch[2]} triệu` };
  }

  // Dưới X triệu: "dưới X", "không vượt quá X", "không quá X", "tối đa X", "<= X", "< X"
  const underMatch = cleaned.match(
    /(?:duoi|<=|toi da|khong vuot qua|khong qua|khong hon|it hon|<)\s*(\d+(?:[.,]\d+)?)\s*(?:tr|trieu|cu|m)(?![a-z0-9])/
  );
  if (underMatch) {
    const max = parseFloat(underMatch[1].replace(',', '.')) * 1_000_000;
    return { min: 0, max, label: `dưới ${underMatch[1]} triệu` };
  }

  // Trên X triệu
  const overMatch = cleaned.match(
    /(?:tren|>=|tu|hon|>)\s*(\d+(?:[.,]\d+)?)\s*(?:tr|trieu|cu|m)(?![a-z0-9])/
  );
  if (overMatch) {
    const min = parseFloat(overMatch[1].replace(',', '.')) * 1_000_000;
    return { min, max: Infinity, label: `trên ${overMatch[1]} triệu` };
  }

  // Tầm / khoảng X triệu (±20%)
  const aroundMatch = cleaned.match(
    /(?:tam|khoang|quanh|gia)?\s*(\d+(?:[.,]\d+)?)\s*(?:tr|trieu|cu)(?![a-z0-9])/
  );
  if (aroundMatch) {
    const center = parseFloat(aroundMatch[1].replace(',', '.')) * 1_000_000;
    return {
      min: Math.max(0, center * 0.78),
      max: center * 1.18,
      center,
      label: `tầm ${aroundMatch[1]} triệu`,
    };
  }

  return null;
}

function buildNeedSummary(needs = {}, categories = []) {
  const parts = [];
  if (needs.purpose && PURPOSE_LABELS[needs.purpose]) {
    parts.push(`mục đích: ${PURPOSE_LABELS[needs.purpose]}`);
  }
  if (needs.category_id && needs.category_id !== 'all') {
    const cat = categories.find((c) => String(c.id) === String(needs.category_id));
    if (cat) parts.push(`danh mục: ${cat.name}`);
  }
  if (needs.budget && needs.budget !== 'all' && BUDGET_RANGES[needs.budget]) {
    parts.push(`ngân sách: ${BUDGET_RANGES[needs.budget].label}`);
  }
  return parts.join(', ');
}

function runLocalAdvisor({ message, needs = {}, history = [], products, categories }) {
  const rawMessage = String(message || '').trim();
  const norm = normalizeText(rawMessage);
  const inStockProducts = products.filter((p) => p.in_stock);
  const poolProducts = inStockProducts.length ? inStockProducts : products;

  // Chào hỏi cơ bản không kèm nhu cầu cụ thể
  const isPureGreeting =
    !needs.purpose &&
    (!needs.category_id || needs.category_id === 'all') &&
    (!needs.budget || needs.budget === 'all') &&
    /^(xin chao|chao|hello|hi|hey|alo|em thao oi|thao oi|shop oi|ad oi)\b/.test(norm) &&
    norm.split(' ').length <= 5;

  if (isPureGreeting) {
    return {
      reply:
        'Dạ em Thảo chào anh/chị ạ! Rất vui được hỗ trợ anh/chị tại **NDTech**.\n\nAnh/chị có thể chọn nhanh nhu cầu ở khung phía trên, hoặc nhắn trực tiếp cho em biết anh/chị đang tìm thiết bị gì (điện thoại, laptop, tai nghe, đồng hồ...), dùng cho mục đích nào và tầm ngân sách dự kiến để em Thảo tư vấn chuẩn xác nhất nhé ạ.',
      product_ids: [],
      follow_up_questions: [
        'Tư vấn laptop học tập dưới 25 triệu',
        'Tìm tai nghe chống ồn tốt nhất',
        'Điện thoại chụp ảnh đẹp tầm 20 triệu',
      ],
    };
  }

  // Hỏi chương trình Tết Đinh Mùi 2027 / Vòng quay may mắn / Mã giảm giá
  const mentionsSpecificProduct =
    /(iphone|macbook|samsung|laptop|dien thoai|tai nghe|dong ho|man hinh|chuot|loa|ipad|xiaomi|oppo|garmin|sony|asus|lenovo|dell|logitech|jbl|airpods)/.test(
      norm
    );
  const asksTetPromo = /(khai xuan|dinh mui|vong quay|li xi|voucher|ma giam|ndtet2027|lixi500|xuan5pt|uu dai tet|khuyen mai tet|chuong trinh tet)/.test(
    norm
  );

  if (
    !needs.purpose &&
    (!needs.category_id || needs.category_id === 'all') &&
    asksTetPromo &&
    !mentionsSpecificProduct
  ) {
    return {
      reply:
        'Dạ em Thảo xin giới thiệu tới anh/chị **Chương trình Khai Xuân Đinh Mùi 2027 · Vòng Quay May Mắn Lì Xì đến 500.000₫** đang diễn ra tại **NDTech** ạ:\n\n• **Vòng Quay May Mắn:** Mỗi ngày anh/chị được nhận **3 lượt quay miễn phí** (có ô **+1 Lượt**), cơ hội trúng lì xì trực tiếp đến **500.000₫** hoặc giảm đến **8%**.\n• **Mã `NDTET2027`:** Giảm ngay **300.000₫** cho đơn từ **5.000.000₫**.\n• **Mã `LIXI500`:** Giảm ngay **500.000₫** cho đơn từ **15.000.000₫**.\n• **Mã `XUAN5PT`:** Giảm **5%** (tối đa **700.000₫**) cho đơn từ **2.000.000₫**.\n\nCả 3 mã công khai đều áp dụng đến **31/03/2027** ngay tại bước thanh toán. Anh/chị đang muốn chọn thiết bị nào để em Thảo tư vấn kèm mã giảm tối ưu nhất ạ?',
      product_ids: [],
      follow_up_questions: [
        'Tư vấn laptop dùng mã LIXI500',
        'Điện thoại chụp ảnh đẹp dưới 25 triệu',
        'Chính sách bảo hành & giao hàng thế nào?',
      ],
    };
  }

  // Hỏi chính sách cửa hàng
  if (
    !needs.purpose &&
    (!needs.category_id || needs.category_id === 'all') &&
    /(bao hanh|doi tra|giao hang|van chuyen|ship|tra gop|hotline|dia chi|showroom)/.test(norm) &&
    !mentionsSpecificProduct
  ) {
    return {
      reply:
        'Dạ em Thảo xin thông tin chính sách tại **NDTech** tới anh/chị ạ:\n\n• **Giao hàng:** Miễn phí toàn quốc, giao nhanh nội thành trong 2 giờ.\n• **Bảo hành:** 100% hàng chính hãng, bảo hành 12 tháng 1 đổi 1.\n• **Đổi trả:** Hỗ trợ đổi trả miễn phí trong 30 ngày nếu phát sinh lỗi.\n• **Hỗ trợ thêm:** Trả góp 0% qua thẻ và thu cũ đổi mới trợ giá.\n• **Ưu đãi Tết 2027:** Chương trình **Khai Xuân Đinh Mùi 2027 · Vòng Quay May Mắn Lì Xì đến 500.000₫** kèm 3 mã giảm công khai: **`NDTET2027`** (giảm 300K đơn từ 5tr), **`LIXI500`** (giảm 500K đơn từ 15tr), **`XUAN5PT`** (giảm 5% tối đa 700K đơn từ 2tr).\n• **Hotline / Showroom:** 1900 6868 · 128 Lê Lợi, Quận 1, TP.HCM.\n\nAnh/chị đang quan tâm dòng sản phẩm nào để em Thảo kiểm tra giá ưu đãi và tư vấn thêm ạ?',
      product_ids: [],
      follow_up_questions: [
        'Xem các mẫu đang giảm giá sâu',
        'Cho mình hỏi về vòng quay lì xì Tết 2027',
        'Tư vấn laptop văn phòng mỏng nhẹ',
      ],
    };
  }

  // Xác định ngân sách ưu tiên từ text hoặc bộ chọn
  const textBudget = parseBudgetFromText(rawMessage);
  const selectedBudget =
    needs.budget && needs.budget !== 'all' && BUDGET_RANGES[needs.budget]
      ? BUDGET_RANGES[needs.budget]
      : null;
  const activeBudget = textBudget || selectedBudget;

  // Xác định danh mục mục tiêu từ bộ chọn hoặc từ khóa
  let targetCategoryIds = new Set();
  if (needs.category_id && needs.category_id !== 'all') {
    targetCategoryIds.add(Number(needs.category_id));
  }

  const categoryKeywords = [
    { match: /(dien thoai|smartphone|iphone|samsung|galaxy|xiaomi 15|oppo|find x8)/, catMatch: 'dien thoai' },
    { match: /(laptop|may tinh xach tay|macbook|zenbook|lenovo|loq)/, catMatch: 'laptop' },
    { match: /(may tinh bang|tablet|ipad|xiaomi pad)/, catMatch: 'may tinh bang' },
    { match: /(dong ho|watch|smartwatch|garmin|huawei watch|apple watch)/, catMatch: 'dong ho' },
    { match: /(tai nghe|loa|am thanh|sony|xm5|airpods|jbl|bluetooth|chong on)/, catMatch: 'am thanh' },
    { match: /(man hinh|monitor|dell|ultrasharp|chuot|mouse|logitech|phu kien)/, catMatch: 'phu kien' },
  ];

  for (const rule of categoryKeywords) {
    if (rule.match.test(norm)) {
      const cat = categories.find((c) => normalizeText(c.name).includes(rule.catMatch));
      if (cat) targetCategoryIds.add(Number(cat.id));
    }
  }

  // Nhận diện mục đích sử dụng từ bộ chọn + nội dung tin nhắn
  const purposes = new Set();
  if (needs.purpose) purposes.add(needs.purpose);
  if (/(hoc tap|sinh vien|van phong|di lam|word|excel|mong nhe|pin trau|cong tac|lap trinh|code)/.test(norm)) {
    purposes.add('office');
  }
  if (/(choi game|gaming|rtx|do hoa 3d|render|edit video|manh nhat|hieu nang cao)/.test(norm)) {
    purposes.add('gaming');
  }
  if (/(chup anh|camera|quay phim|leica|quay video|chup hinh)/.test(norm)) {
    purposes.add('photo');
  }
  if (/(nghe nhac|chong on|am thanh|tai nghe|loa|bass)/.test(norm)) {
    purposes.add('audio');
  }
  if (/(chay bo|the thao|suc khoe|tap gym|nhip tim|gps|pin 14 ngay)/.test(norm)) {
    purposes.add('fitness');
  }
  if (/(man hinh|4k|lam mau|chuan mau|goc lam viec|chuot|cong thai hoc|desk)/.test(norm)) {
    purposes.add('workspace');
  }
  if (/(qua tang|tang ban|tang nguoi yeu|sang trong|tinh te)/.test(norm)) {
    purposes.add('gift');
  }

  // Từ khóa so sánh hoặc giảm giá / rẻ nhất / tốt nhất
  const wantsCheapest = /(re nhat|gia re|tiet kiem|sinh vien|gia mem)/.test(norm);
  const wantsBest = /(tot nhat|xin nhat|cao cap|flagship|manh nhat)/.test(norm);
  const wantsDiscount = /(giam gia|khuyen mai|sale|uu dai|giam sau)/.test(norm);
  const isCompare = /(so sanh|hay la|nen chon|nen lay| vs |giua )/.test(norm);

  // Chấm điểm từng sản phẩm thật trong MySQL
  const scored = poolProducts.map((p) => {
    const hay = normalizeText(`${p.name} ${p.category_name} ${p.description} ${p.badge}`);
    let score = 0;

    // 1. Khớp trực tiếp từ khóa tên sản phẩm / thương hiệu
    const brandTokens = [
      'iphone 16 pro max',
      'iphone 16',
      'iphone 15',
      'iphone',
      's25 ultra',
      's25',
      'samsung',
      'galaxy',
      'xiaomi pad',
      'xiaomi 15',
      'xiaomi',
      'oppo',
      'find x8',
      'macbook pro',
      'macbook air m3',
      'macbook air m2',
      'macbook',
      'asus',
      'zenbook',
      'lenovo',
      'loq',
      'ipad',
      'apple watch',
      'huawei',
      'garmin',
      'sony',
      'xm5',
      'airpods',
      'jbl',
      'dell',
      'ultrasharp',
      'logitech',
      'mx master',
      'apple',
    ];
    for (const token of brandTokens) {
      if (norm.includes(token) && hay.includes(token)) {
        score += token.includes(' ') ? 36 : 22;
      }
    }

    // 2. Khớp danh mục
    if (targetCategoryIds.size > 0) {
      if (targetCategoryIds.has(Number(p.category_id))) score += 28;
      else score -= 18;
    }

    // 3. Khớp mục đích sử dụng
    if (purposes.has('office')) {
      if (/(macbook air|zenbook|ipad|mx master|ultrasharp|airpods)/.test(hay)) score += 24;
      if (/(laptop|may tinh bang)/.test(hay)) score += 10;
    }
    if (purposes.has('gaming')) {
      if (/(loq|gaming|rtx|macbook pro|m4|s25 ultra)/.test(hay)) score += 30;
    }
    if (purposes.has('photo')) {
      if (/(pro max|ultra|leica|camera|find x8|iphone 16|xiaomi 15)/.test(hay)) score += 28;
      if (/dien thoai/.test(hay)) score += 10;
    }
    if (purposes.has('audio')) {
      if (/(xm5|airpods|jbl|tai nghe|loa|chong on)/.test(hay)) score += 30;
    }
    if (purposes.has('fitness')) {
      if (/(garmin|forerunner|apple watch|huawei watch|chay bo|the thao)/.test(hay)) score += 32;
    }
    if (purposes.has('workspace')) {
      if (/(ultrasharp|dell|mx master|logitech|macbook|zenbook|4k)/.test(hay)) score += 28;
    }
    if (purposes.has('gift')) {
      if (/(airpods|apple watch|sony|iphone 16|macbook air|jbl)/.test(hay)) score += 22;
    }

    // 4. Khớp tầm ngân sách
    let budgetFit = 'neutral';
    if (activeBudget) {
      if (p.price >= activeBudget.min && p.price <= activeBudget.max) {
        score += 24;
        budgetFit = 'exact';
        if (activeBudget.center) {
          const diffRatio = Math.abs(p.price - activeBudget.center) / activeBudget.center;
          score += Math.max(0, Math.round(12 - diffRatio * 20));
        }
      } else {
        const dist =
          p.price < activeBudget.min ? activeBudget.min - p.price : p.price - activeBudget.max;
        if (dist <= 3_500_000) {
          score += 4;
          budgetFit = 'near';
        } else {
          score -= 22;
          budgetFit = 'far';
        }
      }
    }

    // 5. Ưu tiên theo tiêu chí giá / giảm giá
    const discountPct =
      p.original_price && p.original_price > p.price
        ? Math.round(((p.original_price - p.price) / p.original_price) * 100)
        : 0;
    if (wantsDiscount) score += discountPct;
    if (wantsCheapest) score += Math.max(0, 15 - p.price / 3_000_000);
    if (wantsBest) score += Math.min(18, p.price / 2_500_000);

    return { product: p, score, budgetFit, discountPct };
  });

  scored.sort((a, b) => b.score - a.score || b.discountPct - a.discountPct);

  // Nếu khách chỉ nói rất chung chung (chưa chọn danh mục/mục đích/ngân sách/từ khóa)
  const hasAnySignal =
    targetCategoryIds.size > 0 ||
    purposes.size > 0 ||
    Boolean(activeBudget) ||
    wantsDiscount ||
    wantsCheapest ||
    wantsBest ||
    scored[0]?.score >= 15;

  if (!hasAnySignal) {
    const topPicks = scored.slice(0, 2).map((s) => s.product);
    return {
      reply:
        'Dạ em Thảo rất sẵn lòng hỗ trợ anh/chị ạ! Để em gợi ý đúng thiết bị ưng ý nhất, anh/chị cho em xin thêm 2 thông tin nhỏ nhé:\n\n1. Anh/chị đang tìm **nhóm sản phẩm** nào và dùng cho **mục đích chính** gì ạ?\n2. **Tầm ngân sách** dự kiến của anh/chị khoảng bao nhiêu ạ?\n\nTrong lúc chờ anh/chị chia sẻ thêm, em xin gửi trước 2 mẫu đang được yêu thích tại **NDTech** để anh/chị tham khảo nhanh:',
      product_ids: topPicks.map((p) => p.id),
      follow_up_questions: [
        'Mình cần laptop văn phòng tầm 20 triệu',
        'Tìm điện thoại chụp ảnh đẹp dưới 25 triệu',
        'Gợi ý tai nghe chống ồn đi làm',
      ],
    };
  }

  // Chọn tối đa 3 sản phẩm sát nhất; nếu có ngân sách và đã có máy khớp đúng (exact) thì KHÔNG trộn máy vượt trần (near)
  let chosen = [];
  if (activeBudget) {
    const exactMatches = scored.filter((s) => s.budgetFit === 'exact');
    if (exactMatches.length > 0) {
      const exactInCat =
        targetCategoryIds.size > 0
          ? exactMatches.filter((s) => targetCategoryIds.has(Number(s.product.category_id)))
          : [];
      const exactCandidates =
        exactInCat.length > 0
          ? exactInCat
          : exactMatches.filter((s) => s.score > 0).length > 0
            ? exactMatches.filter((s) => s.score > 0)
            : exactMatches;
      chosen = exactCandidates.slice(0, 3);
    } else {
      const nearMatches = scored.filter((s) => s.budgetFit === 'near');
      const nearCandidates =
        nearMatches.filter((s) => s.score > 0).length > 0
          ? nearMatches.filter((s) => s.score > 0)
          : nearMatches.length > 0
            ? nearMatches
            : scored;
      chosen = nearCandidates.slice(0, 3);
    }
  } else {
    chosen = scored.filter((s) => s.score > 0).slice(0, 3);
    if (chosen.length === 0) {
      chosen = scored.slice(0, 3);
    }
  }

  const exactBudgetCount = activeBudget ? chosen.filter((c) => c.budgetFit === 'exact').length : chosen.length;
  const needSummary = buildNeedSummary(needs, categories);

  let intro = '';
  if (isCompare && chosen.length >= 2) {
    intro = `Dạ cảm ơn anh/chị đã hỏi em Thảo ạ. Em xin so sánh nhanh các lựa chọn phù hợp hiện có tại **NDTech** để anh/chị dễ cân nhắc:`;
  } else if (activeBudget && exactBudgetCount === 0) {
    intro = `Dạ em Thảo cảm ơn anh/chị đã chia sẻ nhu cầu${needSummary ? ` (${needSummary})` : ''} ạ. Hiện tại trong kho **NDTech** chưa có mẫu nằm trọn trong mức **${activeBudget.label}**, nên em xin phép đề xuất các phương án **sát tầm giá và đáng tiền nhất** để anh/chị tham khảo:`;
  } else {
    intro = `Dạ em Thảo cảm ơn anh/chị đã chia sẻ nhu cầu${needSummary ? ` (${needSummary})` : ''} ạ. Dựa trên sản phẩm và mức giá ưu đãi hiện có tại **NDTech**, em xin đề xuất **${chosen.length} lựa chọn phù hợp nhất**:`;
  }

  const lines = chosen.map((item, idx) => {
    const p = item.product;
    const oldPart =
      p.original_price && p.original_price > p.price
        ? ` (giá gốc ${formatVND(p.original_price)}, giảm ${item.discountPct}%)`
        : '';
    const shortDesc = p.description ? p.description.slice(0, 110).replace(/\s+\S*$/, '') : p.category_name;
    return `${idx + 1}. **${p.name}** — **${formatVND(p.price)}**${oldPart}\n   • ${shortDesc}${p.description && p.description.length > 110 ? '...' : ''}`;
  });

  const promoNote =
    wantsDiscount || asksTetPromo
      ? '\n\n🎁 **Ưu đãi Tết Đinh Mùi 2027:** Anh/chị nhớ tham gia **Vòng Quay May Mắn** (3 lượt/ngày, lì xì đến **500.000₫**) hoặc nhập mã **`NDTET2027`** (-300K đơn từ 5tr), **`LIXI500`** (-500K đơn từ 15tr), **`XUAN5PT`** (-5% tối đa 700K đơn từ 2tr) khi thanh toán nhé ạ.'
      : '';

  const outro = `${promoNote}\n\nAnh/chị có thể bấm trực tiếp vào thẻ sản phẩm bên dưới để **xem chi tiết** hoặc **thêm vào giỏ hàng** ngay ạ. Nếu anh/chị muốn em Thảo so sánh kỹ hơn giữa các mẫu trên hoặc điều chỉnh tầm giá, cứ nhắn em nhé!`;

  const followUps = [];
  if (chosen.length >= 2) {
    followUps.push(`So sánh ${chosen[0].product.name.split(' ').slice(0, 3).join(' ')} và ${chosen[1].product.name.split(' ').slice(0, 3).join(' ')}`);
  }
  followUps.push('Có mẫu nào giá mềm hơn không em?');
  followUps.push('Chính sách bảo hành & giao hàng thế nào?');

  return {
    reply: `${intro}\n\n${lines.join('\n\n')}${outro}`,
    product_ids: chosen.map((c) => c.product.id),
    follow_up_questions: followUps.slice(0, 3),
  };
}

async function callGeminiAdvisor({ message, needs = {}, history = [], products, categories }) {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) return null;

  const model = (process.env.GEMINI_MODEL || GEMINI_DEFAULT_MODEL).trim();
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const catalogCompact = products.map((p) => ({
    id: p.id,
    name: p.name,
    category: p.category_name,
    price_vnd: p.price,
    original_price_vnd: p.original_price,
    in_stock: p.in_stock,
    badge: p.badge,
    description: p.description,
  }));

  const needSummary = buildNeedSummary(needs, categories);

  const systemInstruction = `Bạn là **Em Thảo**, chuyên viên tư vấn bán hàng của cửa hàng công nghệ **NDTech** (Việt Nam).

PHONG CÁCH GIAO TIẾP (BẮT BUỘC):
- Luôn lễ phép, lịch sự, chuyên nghiệp, tận tâm và tự nhiên như chuyên viên tư vấn cao cấp.
- Xưng "em Thảo" hoặc "em", gọi khách hàng là "anh/chị". Mở đầu lịch sự ("Dạ..."), kết thúc gợi mở tinh tế.
- Trình bày ngắn gọn, rõ ràng, dễ đọc (dùng gạch đầu dòng và in đậm **tên sản phẩm**, **giá tiền** khi cần). Không dùng giọng máy móc, không lạm dụng emoji.

QUY TẮC DỮ LIỆU SẢN PHẨM & GIÁ THÀNH (TUYỆT ĐỐI TUÂN THỦ):
1. CHỈ ĐƯỢC phép tư vấn các sản phẩm có thật trong DANH SÁCH SẢN PHẨM NDTECH bên dưới. Tuyệt đối KHÔNG tự bịa sản phẩm hoặc giá không có trong danh sách.
2. Mọi mức giá nhắc đến PHẢI khớp chính xác 100% với trường "price_vnd" (và "original_price_vnd" nếu có khuyến mãi), định dạng tiền Việt Nam (ví dụ: 24.990.000₫).
3. Ưu tiên sản phẩm có "in_stock": true. Nếu sản phẩm hết hàng, phải báo rõ là tạm hết và gợi ý mẫu thay thế đang còn hàng.
4. Khi khách hỏi chung chung chưa rõ mục đích/ngân sách, hãy hỏi lại lịch sự 1–2 câu ngắn để nắm rõ nhu cầu, có thể gợi ý trước 1–2 mẫu tiêu biểu.
5. Khi khách đã nêu rõ nhu cầu hoặc chọn bộ lọc nhu cầu, chọn từ 1 đến 3 sản phẩm phù hợp nhất, giải thích ngắn gọn VÌ SAO từng sản phẩm khớp với nhu cầu và ngân sách đó.
6. Nếu không có sản phẩm khớp 100% tầm giá, xin lỗi khéo léo và đề xuất lựa chọn gần tầm giá nhất đang có tại NDTech.
7. Chính sách NDTech: Giao nhanh nội thành 2 giờ (freeship toàn quốc), bảo hành chính hãng 12 tháng 1 đổi 1, đổi trả miễn phí 30 ngày, hỗ trợ trả góp 0% & thu cũ đổi mới, hotline 1900 6868, showroom 128 Lê Lợi, Quận 1, TP.HCM.
8. Khuyến mãi Tết đang diễn ra: **Chương trình Khai Xuân Đinh Mùi 2027 · Vòng Quay May Mắn Lì Xì đến 500.000₫** (3 lượt quay miễn phí/ngày, có ô +1 Lượt, mã quay trúng dùng 1 lần trong 30 ngày). Ba mã Tết công khai (hạn 31/03/2027):
   - \`NDTET2027\`: giảm 300.000₫ cho đơn từ 5.000.000₫.
   - \`LIXI500\`: giảm 500.000₫ cho đơn từ 15.000.000₫.
   - \`XUAN5PT\`: giảm 5% (tối đa 700.000₫) cho đơn từ 2.000.000₫.
   Chủ động gợi ý mã Tết phù hợp khi khách hỏi ưu đãi hoặc khi sản phẩm tư vấn đạt ngưỡng đơn tối thiểu.

ĐỊNH DẠNG ĐẦU RA BẮT BUỘC (JSON thuần, không bọc markdown):
{
  "reply": "Nội dung trả lời tiếng Việt lễ phép của em Thảo",
  "product_ids": [danh sách số nguyên id sản phẩm gợi ý từ danh sách NDTech, tối đa 3 id; để [] nếu chỉ chào hỏi/hỏi chính sách],
  "follow_up_questions": ["2-3 câu gợi ý hỏi tiếp ngắn gọn bằng tiếng Việt để khách bấm nhanh"]
}

DANH SÁCH SẢN PHẨM NDTECH HIỆN TẠI (DỮ LIỆU LIVE TỪ CỬA HÀNG):
${JSON.stringify(catalogCompact)}`;

  const contents = [];
  const safeHistory = Array.isArray(history) ? history.slice(-8) : [];
  for (const h of safeHistory) {
    if (!h || !h.text) continue;
    contents.push({
      role: h.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: String(h.text).slice(0, 1200) }],
    });
  }

  const userTurnParts = [];
  if (needSummary) {
    userTurnParts.push(`[Nhu cầu khách vừa chọn trên khung chọn nhanh]: ${needSummary}`);
  }
  if (message && String(message).trim()) {
    userTurnParts.push(`[Tin nhắn của khách hàng]: ${String(message).trim()}`);
  } else if (needSummary) {
    userTurnParts.push(
      '[Tin nhắn của khách hàng]: Nhờ em Thảo tư vấn giúp các sản phẩm phù hợp nhất với nhu cầu anh/chị vừa chọn.'
    );
  }

  contents.push({
    role: 'user',
    parts: [{ text: userTurnParts.join('\n') }],
  });

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 16000);

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: systemInstruction }],
        },
        contents,
        generationConfig: {
          temperature: 0.45,
          maxOutputTokens: 1024,
          responseMimeType: 'application/json',
        },
      }),
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => '');
      throw new Error(`Gemini HTTP ${response.status}: ${errText.slice(0, 200)}`);
    }

    const data = await response.json();
    const rawText =
      data?.candidates?.[0]?.content?.parts
        ?.map((part) => part.text || '')
        .join('')
        .trim() || '';

    if (!rawText) throw new Error('Gemini trả về nội dung rỗng');

    const cleaned = rawText
      .replace(/^```json\s*/i, '')
      .replace(/^```\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();
    const parsed = JSON.parse(cleaned);

    if (!parsed || typeof parsed.reply !== 'string' || !parsed.reply.trim()) {
      throw new Error('Phản hồi Gemini thiếu trường reply');
    }

    return {
      reply: parsed.reply.trim(),
      product_ids: Array.isArray(parsed.product_ids) ? parsed.product_ids : [],
      follow_up_questions: Array.isArray(parsed.follow_up_questions)
        ? parsed.follow_up_questions.filter((q) => typeof q === 'string' && q.trim()).slice(0, 3)
        : [],
    };
  } finally {
    clearTimeout(timeout);
  }
}

// GET /api/chat/status - Kiểm tra trạng thái cấu hình Gemini (không tiết lộ API key)
router.get('/status', (_req, res) => {
  const hasGeminiKey = Boolean((process.env.GEMINI_API_KEY || '').trim());
  res.json({
    assistant: 'Em Thảo',
    provider: hasGeminiKey ? 'gemini' : 'local',
    model: hasGeminiKey ? (process.env.GEMINI_MODEL || GEMINI_DEFAULT_MODEL).trim() : 'ndtech-local-advisor',
  });
});

// POST /api/chat - Tư vấn sản phẩm NDTech (ưu tiên Gemini API, tự fallback nội bộ khi chưa có key hoặc lỗi mạng)
router.post('/', async (req, res, next) => {
  try {
    const { message = '', needs = {}, history = [] } = req.body || {};
    const hasMessage = typeof message === 'string' && message.trim().length > 0;
    const hasNeeds = Boolean(
      needs &&
        ((needs.purpose && needs.purpose !== '') ||
          (needs.category_id && needs.category_id !== 'all') ||
          (needs.budget && needs.budget !== 'all'))
    );

    if (!hasMessage && !hasNeeds) {
      return res.status(400).json({
        message: 'Anh/chị vui lòng chọn nhu cầu hoặc nhập nội dung cần em Thảo tư vấn ạ.',
      });
    }

    const [[categories], [rawProducts]] = await Promise.all([
      pool.query('SELECT id, name, slug FROM categories ORDER BY id ASC'),
      pool.query(`
        SELECT p.id, p.name, p.category_id, c.name AS category_name,
               p.price, p.original_price, p.stock, p.badge, p.description, p.image_url
        FROM products p
        LEFT JOIN categories c ON c.id = p.category_id
        ORDER BY p.is_featured DESC, p.id DESC
      `),
    ]);

    const products = rawProducts.map(toPublicProduct);
    const productById = new Map(products.map((p) => [Number(p.id), p]));

    let result = null;
    let provider = 'local';

    if ((process.env.GEMINI_API_KEY || '').trim()) {
      try {
        result = await callGeminiAdvisor({ message, needs, history, products, categories });
        provider = 'gemini';
      } catch (geminiErr) {
        console.warn('[Em Thảo / Gemini fallback]', geminiErr.message);
      }
    }

    if (!result) {
      result = runLocalAdvisor({ message, needs, history, products, categories });
      provider = 'local';
    }

    // Luôn đối chiếu ID sản phẩm với dữ liệu live từ MySQL để đảm bảo đúng giá & sản phẩm thật
    const uniqueIds = [...new Set((result.product_ids || []).map((id) => Number(id)))].filter((id) =>
      productById.has(id)
    );
    const recommendedProducts = uniqueIds.slice(0, 3).map((id) => productById.get(id));

    return res.json({
      assistant: 'Em Thảo',
      provider,
      reply: result.reply,
      products: recommendedProducts,
      follow_up_questions: result.follow_up_questions || [],
    });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
