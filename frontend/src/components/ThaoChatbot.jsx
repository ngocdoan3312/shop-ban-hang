import React, { useState, useEffect, useRef } from 'react';
import {
  MessageCircle,
  X,
  Send,
  Sparkles,
  RotateCcw,
  ChevronDown,
  ChevronUp,
  ShoppingBag,
  Eye,
  SlidersHorizontal,
} from 'lucide-react';
import { api } from '../api';
import { formatVND } from '../utils/format';

const PURPOSE_OPTIONS = [
  { id: 'office', label: 'Học tập · Văn phòng' },
  { id: 'gaming', label: 'Chơi game · Đồ họa' },
  { id: 'photo', label: 'Chụp ảnh · Quay phim' },
  { id: 'audio', label: 'Nghe nhạc · Chống ồn' },
  { id: 'fitness', label: 'Thể thao · Sức khỏe' },
  { id: 'workspace', label: 'Màn hình · Góc làm việc' },
  { id: 'gift', label: 'Quà tặng tinh tế' },
];

const BUDGET_OPTIONS = [
  { id: 'all', label: 'Mọi mức giá' },
  { id: 'under_5', label: 'Dưới 5 triệu' },
  { id: '5_15', label: '5 – 15 triệu' },
  { id: '15_25', label: '15 – 25 triệu' },
  { id: 'over_25', label: 'Trên 25 triệu' },
];

const INITIAL_MESSAGE = {
  id: 'welcome',
  role: 'assistant',
  text:
    'Dạ em Thảo chào anh/chị ạ! Em là chuyên viên tư vấn sản phẩm của **NDTech**.\n\nAnh/chị có thể **chọn nhanh nhu cầu** ở Phần 1 phía trên, hoặc **nhập trực tiếp nhu cầu khác** ở Phần 2 bên dưới để em Thảo tìm đúng sản phẩm và mức giá ưu đãi nhất cho anh/chị nhé ạ.',
  products: [],
  followUps: [
    'Tư vấn laptop học tập dưới 25 triệu',
    'Tìm tai nghe chống ồn tốt nhất',
    'So sánh iPhone 16 và Samsung S25',
  ],
};

function renderFormattedText(text = '') {
  const lines = String(text).split('\n');
  return lines.map((line, lineIdx) => {
    const tokens = line.split(/(\*\*[^*]+\*\*)/g);
    return (
      <React.Fragment key={lineIdx}>
        {tokens.map((token, idx) =>
          token.startsWith('**') && token.endsWith('**') ? (
            <strong key={idx}>{token.slice(2, -2)}</strong>
          ) : (
            <React.Fragment key={idx}>{token}</React.Fragment>
          )
        )}
        {lineIdx < lines.length - 1 && <br />}
      </React.Fragment>
    );
  });
}

export default function ThaoChatbot({ categories = [], onSelectProduct, onAddToCart }) {
  const [open, setOpen] = useState(false);
  const [needsExpanded, setNeedsExpanded] = useState(true);
  const [provider, setProvider] = useState('local');

  // Phần 1: Chọn nhu cầu nhanh
  const [purpose, setPurpose] = useState('');
  const [categoryId, setCategoryId] = useState('all');
  const [budget, setBudget] = useState('all');

  // Phần 2: Trò chuyện & nhập nhu cầu tự do
  const [messages, setMessages] = useState([INITIAL_MESSAGE]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);

  const messagesEndRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    api
      .getChatStatus()
      .then((res) => {
        if (res?.provider) setProvider(res.provider);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (open) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, loading, open]);

  const hasSelectedNeed = Boolean(purpose || categoryId !== 'all' || budget !== 'all');

  function buildVisibleNeedText() {
    const parts = [];
    const pObj = PURPOSE_OPTIONS.find((o) => o.id === purpose);
    if (pObj) parts.push(`Mục đích: ${pObj.label}`);
    if (categoryId !== 'all') {
      const cObj = categories.find((c) => String(c.id) === String(categoryId));
      if (cObj) parts.push(`Danh mục: ${cObj.name}`);
    }
    const bObj = BUDGET_OPTIONS.find((o) => o.id === budget && o.id !== 'all');
    if (bObj) parts.push(`Ngân sách: ${bObj.label}`);
    return parts.join(' · ');
  }

  async function sendToThao({ userDisplayText, rawMessage = '', needsPayload = {} }) {
    if (loading) return;

    const historyForApi = messages
      .filter((m) => m.id !== 'welcome')
      .slice(-8)
      .map((m) => ({ role: m.role, text: m.text }));

    const userMsg = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: userDisplayText,
    };
    setMessages((prev) => [...prev, userMsg]);
    setLoading(true);

    try {
      const res = await api.chatWithThao({
        message: rawMessage,
        needs: needsPayload,
        history: historyForApi,
      });

      if (res?.provider) setProvider(res.provider);

      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: res.reply,
          products: res.products || [],
          followUps: res.follow_up_questions || [],
        },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: 'assistant',
          text: `Dạ em Thảo xin lỗi anh/chị, hệ thống tư vấn đang tạm bận (${err.message}). Anh/chị vui lòng thử lại sau giây lát hoặc gọi hotline **1900 6868** để được hỗ trợ ngay ạ.`,
          products: [],
          followUps: [],
        },
      ]);
    } finally {
      setLoading(false);
    }
  }

  function handleSubmitNeeds() {
    if (!hasSelectedNeed || loading) return;
    const summary = buildVisibleNeedText();
    const extraText = input.trim();
    const displayText = extraText
      ? `${summary}\nYêu cầu thêm: ${extraText}`
      : `Nhờ em Thảo tư vấn giúp: ${summary}`;

    setInput('');
    setNeedsExpanded(false);
    sendToThao({
      userDisplayText: displayText,
      rawMessage: extraText,
      needsPayload: { purpose, category_id: categoryId, budget },
    });
  }

  function handleSubmitFreeText(e) {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || loading) return;
    setInput('');
    setNeedsExpanded(false);
    sendToThao({
      userDisplayText: trimmed,
      rawMessage: trimmed,
      needsPayload: {},
    });
  }

  function handleQuickFollowUp(questionText) {
    if (loading) return;
    setNeedsExpanded(false);
    sendToThao({
      userDisplayText: questionText,
      rawMessage: questionText,
      needsPayload: {},
    });
  }

  function handleResetChat() {
    setMessages([INITIAL_MESSAGE]);
    setPurpose('');
    setCategoryId('all');
    setBudget('all');
    setInput('');
    setNeedsExpanded(true);
  }

  return (
    <div className="thao-widget">
      {!open && (
        <button
          type="button"
          className="thao-launcher"
          onClick={() => setOpen(true)}
          aria-label="Mở hộp tư vấn cùng Em Thảo"
        >
          <span className="thao-launcher-avatar" aria-hidden="true">
            <span>T</span>
            <span className="thao-online-dot" />
          </span>
          <span className="thao-launcher-text">
            <strong>Em Thảo</strong>
            <span>Tư vấn chọn máy NDTech</span>
          </span>
          <MessageCircle size={18} className="thao-launcher-icon" />
        </button>
      )}

      {open && (
        <section
          className="thao-panel"
          role="dialog"
          aria-modal="false"
          aria-label="Trợ lý tư vấn Em Thảo — NDTech"
        >
          {/* HEADER */}
          <div className="thao-header">
            <div className="thao-header-left">
              <div className="thao-avatar" aria-hidden="true">
                <span>T</span>
                <span className="thao-online-dot" />
              </div>
              <div>
                <div className="thao-header-title-row">
                  <h3>Em Thảo</h3>
                  <span className="thao-mode-pill">
                    <Sparkles size={11} />
                    <span>{provider === 'gemini' ? 'Gemini AI' : 'NDTech Advisor'}</span>
                  </span>
                </div>
                <p className="thao-header-sub">Chuyên viên tư vấn · Giá &amp; kho NDTech trực tiếp</p>
              </div>
            </div>

            <div className="thao-header-actions">
              <button
                type="button"
                className="thao-icon-btn"
                onClick={handleResetChat}
                title="Bắt đầu cuộc tư vấn mới"
                aria-label="Làm mới cuộc trò chuyện"
              >
                <RotateCcw size={15} />
              </button>
              <button
                type="button"
                className="thao-icon-btn"
                onClick={() => setOpen(false)}
                title="Đóng khung tư vấn"
                aria-label="Đóng khung tư vấn"
              >
                <X size={17} />
              </button>
            </div>
          </div>

          {/* PHẦN 1: CHỌN NHU CẦU NHANH */}
          <div className={`thao-section-needs ${needsExpanded ? 'expanded' : 'collapsed'}`}>
            <button
              type="button"
              className="thao-section-toggle"
              onClick={() => setNeedsExpanded((v) => !v)}
              aria-expanded={needsExpanded}
            >
              <span className="thao-section-label">
                <SlidersHorizontal size={13} />
                <span>PHẦN 1 · CHỌN NHU CẦU NHANH</span>
              </span>
              <span className="thao-toggle-hint">
                {needsExpanded ? (
                  <>
                    <span>Thu gọn</span>
                    <ChevronUp size={15} />
                  </>
                ) : (
                  <>
                    <span>Mở bộ chọn</span>
                    <ChevronDown size={15} />
                  </>
                )}
              </span>
            </button>

            {needsExpanded && (
              <div className="thao-needs-body">
                <div className="thao-need-group">
                  <span className="thao-need-title">1. Mục đích sử dụng</span>
                  <div className="thao-chip-list">
                    {PURPOSE_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        className={`thao-chip ${purpose === opt.id ? 'active' : ''}`}
                        onClick={() => setPurpose((prev) => (prev === opt.id ? '' : opt.id))}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="thao-need-row-2col">
                  <div className="thao-need-group">
                    <label htmlFor="thao-cat-select" className="thao-need-title">
                      2. Nhóm sản phẩm
                    </label>
                    <select
                      id="thao-cat-select"
                      className="thao-select"
                      value={categoryId}
                      onChange={(e) => setCategoryId(e.target.value)}
                    >
                      <option value="all">Tất cả danh mục</option>
                      {categories.map((cat) => (
                        <option key={cat.id} value={String(cat.id)}>
                          {cat.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="thao-need-group">
                    <label htmlFor="thao-budget-select" className="thao-need-title">
                      3. Tầm ngân sách
                    </label>
                    <select
                      id="thao-budget-select"
                      className="thao-select"
                      value={budget}
                      onChange={(e) => setBudget(e.target.value)}
                    >
                      {BUDGET_OPTIONS.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <button
                  type="button"
                  className="thao-submit-needs-btn"
                  disabled={!hasSelectedNeed || loading}
                  onClick={handleSubmitNeeds}
                >
                  <Sparkles size={15} />
                  <span>Nhờ em Thảo tư vấn theo nhu cầu đã chọn</span>
                </button>
              </div>
            )}
          </div>

          {/* PHẦN 2: NHẬP NHU CẦU KHÁC & HỘI THOẠI */}
          <div className="thao-chat-divider">
            <span>PHẦN 2 · NHẬP NHU CẦU KHÁC &amp; TƯ VẤN TRỰC TIẾP</span>
          </div>

          <div className="thao-messages">
            {messages.map((msg) => (
              <div key={msg.id} className={`thao-msg-row ${msg.role}`}>
                {msg.role === 'assistant' && (
                  <span className="thao-mini-avatar" aria-hidden="true">
                    T
                  </span>
                )}
                <div className="thao-msg-col">
                  <div className={`thao-bubble ${msg.role}`}>
                    {renderFormattedText(msg.text)}
                  </div>

                  {/* Thẻ sản phẩm gợi ý trực tiếp từ kho NDTech */}
                  {msg.products && msg.products.length > 0 && (
                    <div className="thao-product-list">
                      {msg.products.map((prod) => {
                        const disc =
                          prod.original_price && Number(prod.original_price) > Number(prod.price)
                            ? Math.round(
                                ((Number(prod.original_price) - Number(prod.price)) /
                                  Number(prod.original_price)) *
                                  100
                              )
                            : 0;
                        return (
                          <div key={prod.id} className="thao-prod-card">
                            <div
                              className="thao-prod-thumb"
                              onClick={() => onSelectProduct(prod)}
                              role="button"
                              tabIndex={0}
                              onKeyDown={(e) => e.key === 'Enter' && onSelectProduct(prod)}
                            >
                              <img
                                src={prod.image_url || '/images/product-default.svg'}
                                alt={prod.name}
                              />
                            </div>
                            <div className="thao-prod-info">
                              <span className="thao-prod-cat">{prod.category_name}</span>
                              <button
                                type="button"
                                className="thao-prod-name"
                                onClick={() => onSelectProduct(prod)}
                              >
                                {prod.name}
                              </button>
                              <div className="thao-prod-price-row">
                                <strong>{formatVND(prod.price)}</strong>
                                {disc > 0 && (
                                  <>
                                    <span className="thao-prod-old">
                                      {formatVND(prod.original_price)}
                                    </span>
                                    <span className="thao-prod-disc">−{disc}%</span>
                                  </>
                                )}
                              </div>
                              <div className="thao-prod-actions">
                                <button
                                  type="button"
                                  className="thao-prod-btn"
                                  onClick={() => onSelectProduct(prod)}
                                >
                                  <Eye size={13} />
                                  <span>Xem chi tiết</span>
                                </button>
                                <button
                                  type="button"
                                  className="thao-prod-btn primary"
                                  disabled={!prod.in_stock}
                                  onClick={() => onAddToCart(prod, 1)}
                                >
                                  <ShoppingBag size={13} />
                                  <span>{prod.in_stock ? 'Thêm giỏ' : 'Hết hàng'}</span>
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Gợi ý hỏi tiếp */}
                  {msg.role === 'assistant' && msg.followUps && msg.followUps.length > 0 && (
                    <div className="thao-followups">
                      {msg.followUps.map((q, i) => (
                        <button
                          key={i}
                          type="button"
                          className="thao-followup-chip"
                          disabled={loading}
                          onClick={() => handleQuickFollowUp(q)}
                        >
                          {q}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))}

            {loading && (
              <div className="thao-msg-row assistant">
                <span className="thao-mini-avatar" aria-hidden="true">
                  T
                </span>
                <div className="thao-bubble assistant thao-typing">
                  <span className="thao-typing-dots" aria-hidden="true">
                    <i />
                    <i />
                    <i />
                  </span>
                  <span>Em Thảo đang tìm sản phẩm phù hợp nhất cho anh/chị...</span>
                </div>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          {/* Ô NHẬP NHU CẦU TỰ DO */}
          <form className="thao-input-bar" onSubmit={handleSubmitFreeText}>
            <input
              ref={inputRef}
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Nhập nhu cầu khác của anh/chị..."
              disabled={loading}
            />
            <button
              type="submit"
              className="thao-send-btn"
              disabled={!input.trim() || loading}
              aria-label="Gửi tin nhắn cho Em Thảo"
            >
              <Send size={16} />
            </button>
          </form>
        </section>
      )}
    </div>
  );
}
