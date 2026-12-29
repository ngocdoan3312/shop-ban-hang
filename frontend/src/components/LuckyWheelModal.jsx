import React, { useEffect, useMemo, useRef, useState } from 'react';
import { X, Gift, Copy, Check, Sparkles, Ticket, Wallet } from 'lucide-react';
import { api } from '../api';
import { formatVND } from '../utils/format';

const WHEEL_SIZE = 330;
const WHEEL_CENTER = WHEEL_SIZE / 2;
const WHEEL_RADIUS = 136;
const RIM_DOT_COUNT = 16;

const WEDGE_PALETTE = [
  { bg: '#991b1b', text: '#fbf7ee', sub: '#f1d99a' },
  { bg: '#18181b', text: '#faf6ec', sub: '#dfc072' },
  { bg: '#a87d2e', text: '#fffdf7', sub: '#fef0c7' },
  { bg: '#b91c1c', text: '#fbf7ee', sub: '#f3dea2' },
  { bg: '#201f1d', text: '#faf6ec', sub: '#dfc072' },
  { bg: '#7f1419', text: '#fbf7ee', sub: '#efd592' },
  { bg: '#966b22', text: '#fffdf7', sub: '#fef0c7' },
  { bg: '#272522', text: '#faf6ec', sub: '#e2c579' },
];

const FALLBACK_SEGMENTS = [
  { label: 'Lì Xì 500K' },
  { label: 'Giảm 50K' },
  { label: 'Lì Xì 200K' },
  { label: 'Giảm 100K' },
  { label: 'Giảm 5%' },
  { label: 'Lì Xì 300K' },
  { label: 'Giảm 150K' },
  { label: 'Giảm 80K' },
];

function polarToCartesian(cx, cy, r, angleDeg) {
  const rad = (angleDeg * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function createWedgePath(cx, cy, r, startDeg, endDeg) {
  const start = polarToCartesian(cx, cy, r, startDeg);
  const end = polarToCartesian(cx, cy, r, endDeg);
  const largeArc = endDeg - startDeg > 180 ? 1 : 0;
  return `M ${cx} ${cy} L ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 ${largeArc} 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)} Z`;
}

function getSegmentText(seg) {
  if (!seg) return { main: 'Lì Xì', sub: '' };
  const raw = String(seg.short_label || seg.label || seg.title || seg.name || 'Lì Xì').trim();
  if (seg.subtitle) return { main: raw, sub: String(seg.subtitle) };
  if (raw.length <= 13) return { main: raw, sub: '' };
  const words = raw.split(/\s+/);
  if (words.length >= 2) {
    const mid = Math.ceil(words.length / 2);
    return {
      main: words.slice(0, mid).join(' '),
      sub: words.slice(mid).join(' '),
    };
  }
  return { main: raw, sub: '' };
}

function formatVoucherBenefit(v) {
  if (!v) return '';
  if (v.title || v.label || v.description) return v.title || v.label || v.description;
  const val = Number(v.discount_value || 0);
  if (v.discount_type === 'percent' && val > 0) {
    const cap = Number(v.max_discount || 0);
    return `Giảm ${val}%${cap > 0 ? ` (tối đa ${formatVND(cap)})` : ''}`;
  }
  if (val > 0) return `Giảm ${formatVND(val)}`;
  return 'Ưu đãi Tết 2027';
}

function formatVoucherCondition(v) {
  if (!v) return '';
  if (v.condition) return v.condition;
  const minOrder = Number(v.min_order_amount ?? v.min_order ?? 0);
  const maxCap = Number(v.max_discount ?? 0);
  const parts = [];
  if (minOrder > 0) parts.push(`Đơn từ ${formatVND(minOrder)}`);
  else parts.push('Áp dụng mọi đơn hàng');
  if (v.discount_type === 'percent' && maxCap > 0) {
    parts.push(`tối đa ${formatVND(maxCap)}`);
  }
  return parts.join(' · ');
}

function copyText(text, showToast) {
  if (!text) return;
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard
      .writeText(text)
      .then(() => showToast?.(`Đã sao chép mã ${text}!`))
      .catch(() => showToast?.(`Mã của bạn: ${text}`));
    return;
  }
  showToast?.(`Mã của bạn: ${text}`);
}

export default function LuckyWheelModal({
  open,
  onClose,
  promoConfig,
  clientId,
  onSpinComplete,
  onApplyVoucher,
  activeVoucherCode,
  showToast,
}) {
  const [spinning, setSpinning] = useState(false);
  const [rotation, setRotation] = useState(0);
  const [spinError, setSpinError] = useState('');
  const [result, setResult] = useState(null);
  const [copiedCode, setCopiedCode] = useState('');
  const [showSparkle, setShowSparkle] = useState(false);

  const timerRef = useRef(null);
  const copyTimerRef = useRef(null);

  const segments = useMemo(() => {
    if (Array.isArray(promoConfig?.segments) && promoConfig.segments.length >= 2) {
      return promoConfig.segments.slice(0, 8);
    }
    return FALLBACK_SEGMENTS;
  }, [promoConfig]);

  const myVouchers = useMemo(() => promoConfig?.my_vouchers || [], [promoConfig]);
  const publicVouchers = useMemo(() => promoConfig?.public_vouchers || [], [promoConfig]);
  const remainingSpins = Number(promoConfig?.remaining_spins ?? 0);
  const wheelReady = Array.isArray(promoConfig?.segments) && promoConfig.segments.length >= 2;
  const sliceAngle = 360 / segments.length;

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    setSpinError('');
    setShowSparkle(false);

    const onKeyDown = (e) => {
      if (e.key === 'Escape' && !spinning) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, spinning, onClose]);

  if (!open) return null;

  function handleSafeClose() {
    if (spinning) return;
    onClose();
  }

  function handleCopy(code) {
    copyText(code, showToast);
    setCopiedCode(code);
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => setCopiedCode(''), 1800);
  }

  async function handleSpin() {
    if (spinning || !wheelReady) return;
    if (remainingSpins <= 0) {
      setSpinError('Bạn đã dùng hết lượt quay miễn phí hôm nay. Quay lại vào ngày mai nhé!');
      return;
    }

    setSpinError('');
    setResult(null);
    setShowSparkle(false);
    setSpinning(true);

    try {
      const data = await api.spinLuckyWheel(clientId);
      let idx = Number(data.segment_index);
      if (!Number.isFinite(idx) || idx < 0 || idx >= segments.length) {
        idx = 0;
      }

      const targetCenter = idx * sliceAngle + sliceAngle / 2;
      const targetMod = (360 - (targetCenter % 360)) % 360;
      const currentMod = ((rotation % 360) + 360) % 360;
      const delta = (targetMod - currentMod + 360) % 360;
      const nextRotation = rotation + 360 * 6 + delta;

      setRotation(nextRotation);

      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => {
        setSpinning(false);
        setResult({
          ...data,
          matchedSegment: data.segment || segments[idx],
        });
        setShowSparkle(true);
        onSpinComplete?.(data);
        if (data.voucher?.code) {
          showToast?.(`Chúc mừng! Bạn trúng mã ${data.voucher.code}`);
        } else if (data.message) {
          showToast?.(data.message);
        }
      }, 4400);
    } catch (err) {
      setSpinning(false);
      setSpinError(err.message || 'Không thể quay lúc này, vui lòng thử lại.');
    }
  }

  const wonVoucher = result?.voucher || null;
  const wonCode = wonVoucher?.code || '';

  return (
    <div className="overlay wheel-overlay" onClick={handleSafeClose}>
      <div
        className="modal wheel-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="lucky-wheel-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header wheel-modal-header">
          <div>
            <span className="wheel-kicker">
              <Sparkles size={13} />
              <span>KHAI XUÂN ĐINH MÙI · 2027</span>
            </span>
            <h2 id="lucky-wheel-title">Vòng Quay Lì Xì &amp; Ví Ưu Đãi</h2>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            onClick={handleSafeClose}
            disabled={spinning}
            aria-label="Đóng vòng quay lì xì"
            title={spinning ? 'Vui lòng chờ vòng quay dừng lại' : 'Đóng'}
          >
            <X size={20} />
          </button>
        </div>

        <div className="wheel-modal-grid">
          {/* CỘT TRÁI: VÒNG QUAY SVG */}
          <section className="wheel-stage-col">
            <div className={`wheel-stage-card ${showSparkle ? 'has-sparkle' : ''}`}>
              <div className="wheel-pointer-wrap" aria-hidden="true">
                <svg width="34" height="36" viewBox="0 0 34 36" fill="none">
                  <path
                    d="M17 34L4 12C4 6.5 9.8 2 17 2C24.2 2 30 6.5 30 12L17 34Z"
                    fill="#991b1b"
                    stroke="#e8c97e"
                    strokeWidth="2.4"
                  />
                  <circle cx="17" cy="12" r="4.2" fill="#f3dea2" />
                </svg>
              </div>

              <div className="wheel-svg-wrap">
                <svg
                  className="wheel-svg-frame"
                  width={WHEEL_SIZE}
                  height={WHEEL_SIZE}
                  viewBox={`0 0 ${WHEEL_SIZE} ${WHEEL_SIZE}`}
                  role="img"
                  aria-label="Vòng quay lì xì Tết 2027 gồm 8 ô ưu đãi"
                >
                  <defs>
                    <linearGradient id="tetGoldRim" x1="0%" y1="0%" x2="100%" y2="100%">
                      <stop offset="0%" stopColor="#ecd28c" />
                      <stop offset="48%" stopColor="#b4832c" />
                      <stop offset="100%" stopColor="#855b16" />
                    </linearGradient>
                    <radialGradient id="tetHubBg" cx="50%" cy="35%" r="70%">
                      <stop offset="0%" stopColor="#2a2621" />
                      <stop offset="100%" stopColor="#121211" />
                    </radialGradient>
                  </defs>

                  {/* Viền ngoài vàng champagne */}
                  <circle cx={WHEEL_CENTER} cy={WHEEL_CENTER} r={157} fill="url(#tetGoldRim)" />
                  <circle cx={WHEEL_CENTER} cy={WHEEL_CENTER} r={141} fill="#18181b" />

                  {/* 16 chấm đèn nhỏ tinh tế */}
                  {Array.from({ length: RIM_DOT_COUNT }).map((_, i) => {
                    const ang = (i * 360) / RIM_DOT_COUNT - 90;
                    const pos = polarToCartesian(WHEEL_CENTER, WHEEL_CENTER, 149, ang);
                    const isEven = i % 2 === 0;
                    return (
                      <circle
                        key={i}
                        cx={pos.x}
                        cy={pos.y}
                        r={isEven ? 3.2 : 2.3}
                        fill={isEven ? '#fff6dc' : '#f0cf7b'}
                        className={spinning ? 'wheel-dot-pulse' : ''}
                        style={{ animationDelay: `${(i % 4) * 0.12}s` }}
                      />
                    );
                  })}

                  {/* Phần quay 8 nan quạt */}
                  <g
                    style={{
                      transform: `rotate(${rotation}deg)`,
                      transformOrigin: `${WHEEL_CENTER}px ${WHEEL_CENTER}px`,
                      transition: spinning
                        ? 'transform 4.4s cubic-bezier(0.14, 0.86, 0.22, 1)'
                        : 'none',
                    }}
                  >
                    {segments.map((seg, i) => {
                      const startDeg = i * sliceAngle - 90;
                      const endDeg = startDeg + sliceAngle;
                      const midDeg = startDeg + sliceAngle / 2;
                      const palette = WEDGE_PALETTE[i % WEDGE_PALETTE.length];
                      const { main, sub } = getSegmentText(seg);
                      const textRadius = 92;
                      const textPos = polarToCartesian(WHEEL_CENTER, WHEEL_CENTER, textRadius, midDeg);

                      return (
                        <g key={seg.id ?? i}>
                          <path
                            d={createWedgePath(WHEEL_CENTER, WHEEL_CENTER, WHEEL_RADIUS, startDeg, endDeg)}
                            fill={palette.bg}
                            stroke="#d4af59"
                            strokeWidth="1.2"
                          />
                          <g transform={`translate(${textPos.x.toFixed(2)}, ${textPos.y.toFixed(2)}) rotate(${midDeg + 90})`}>
                            <text
                              x="0"
                              y={sub ? '-4' : '4'}
                              textAnchor="middle"
                              fill={palette.text}
                              fontSize="12"
                              fontWeight="700"
                              fontFamily="Plus Jakarta Sans, Be Vietnam Pro, sans-serif"
                            >
                              {main}
                            </text>
                            {sub && (
                              <text
                                x="0"
                                y="11"
                                textAnchor="middle"
                                fill={palette.sub}
                                fontSize="9.8"
                                fontWeight="600"
                                fontFamily="Be Vietnam Pro, sans-serif"
                              >
                                {sub}
                              </text>
                            )}
                          </g>
                        </g>
                      );
                    })}

                    <circle
                      cx={WHEEL_CENTER}
                      cy={WHEEL_CENTER}
                      r={WHEEL_RADIUS}
                      fill="none"
                      stroke="#d9b763"
                      strokeWidth="1.5"
                    />
                  </g>

                  {/* Nút tâm "QUAY" */}
                  <g
                    className={`wheel-center-btn ${spinning || remainingSpins <= 0 || !wheelReady ? 'is-disabled' : ''}`}
                    onClick={handleSpin}
                    role="button"
                    tabIndex={0}
                    aria-label="Quay vòng quay lì xì"
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        handleSpin();
                      }
                    }}
                  >
                    <circle cx={WHEEL_CENTER} cy={WHEEL_CENTER} r={34} fill="url(#tetGoldRim)" />
                    <circle cx={WHEEL_CENTER} cy={WHEEL_CENTER} r={29} fill="url(#tetHubBg)" />
                    <text
                      x={WHEEL_CENTER}
                      y={WHEEL_CENTER + 4}
                      textAnchor="middle"
                      fill="#f0d58e"
                      fontSize="12"
                      fontWeight="800"
                      letterSpacing="0.08em"
                      fontFamily="Plus Jakarta Sans, sans-serif"
                    >
                      {spinning ? '•••' : 'QUAY'}
                    </text>
                  </g>
                </svg>

                {showSparkle && (
                  <div className="wheel-sparkles" aria-hidden="true">
                    {Array.from({ length: 10 }).map((_, i) => (
                      <span key={i} className={`sparkle-dot sp-${i + 1}`} />
                    ))}
                  </div>
                )}
              </div>

              <div className="wheel-spins-pill">
                <Gift size={14} />
                <span>
                  {remainingSpins > 0
                    ? `Còn ${remainingSpins} lượt quay miễn phí hôm nay`
                    : 'Bạn đã hết lượt quay miễn phí hôm nay'}
                </span>
              </div>

              {spinError && <div className="alert-error wheel-error">{spinError}</div>}

              <button
                type="button"
                className="btn wheel-spin-cta"
                onClick={handleSpin}
                disabled={spinning || remainingSpins <= 0 || !wheelReady}
              >
                <Gift size={17} />
                <span>
                  {!wheelReady
                    ? 'Đang tải vòng quay...'
                    : spinning
                      ? 'Đang xoay lộc đầu năm...'
                      : remainingSpins > 0
                        ? 'Quay Lì Xì Ngay'
                        : 'Hết lượt quay hôm nay'}
                </span>
              </button>

              {result && (
                <div className="wheel-result-card">
                  <div className="wheel-result-head">
                    <Sparkles size={15} />
                    <span>Chúc mừng! Bạn đã trúng lộc khai xuân</span>
                  </div>
                  <strong className="wheel-result-title">
                    {wonVoucher
                      ? formatVoucherBenefit(wonVoucher)
                      : result.matchedSegment?.label || result.message || 'Chúc bạn năm mới an khang!'}
                  </strong>

                  {wonCode ? (
                    <>
                      <div className="wheel-code-box">
                        <span className="wheel-code-value">{wonCode}</span>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm wheel-mini-copy"
                          onClick={() => handleCopy(wonCode)}
                        >
                          {copiedCode === wonCode ? <Check size={14} /> : <Copy size={14} />}
                          <span>{copiedCode === wonCode ? 'Đã chép' : 'Sao chép mã'}</span>
                        </button>
                      </div>
                      <p className="wheel-result-cond">{formatVoucherCondition(wonVoucher)}</p>
                      <div className="wheel-result-actions">
                        <button
                          type="button"
                          className="btn btn-sm wheel-apply-btn"
                          onClick={() => onApplyVoucher?.(wonCode, true)}
                        >
                          <Ticket size={14} />
                          <span>
                            {activeVoucherCode === wonCode
                              ? 'Đang áp dụng vào giỏ'
                              : 'Áp dụng ngay vào giỏ'}
                          </span>
                        </button>
                      </div>
                    </>
                  ) : (
                    result.message && <p className="wheel-result-cond">{result.message}</p>
                  )}
                </div>
              )}
            </div>
          </section>

          {/* CỘT PHẢI: VÍ LÌ XÌ & MÃ KHAI XUÂN */}
          <section className="wheel-wallet-col">
            <div className="wallet-group">
              <div className="wallet-group-head">
                <div className="wallet-group-title">
                  <Wallet size={16} />
                  <h3>Ví Lì Xì Của Tôi</h3>
                </div>
                <span className="wallet-count">{myVouchers.length}</span>
              </div>

              {myVouchers.length === 0 ? (
                <div className="wallet-empty">
                  <p>
                    Bạn chưa quay trúng bao lì xì nào. Nhấn <strong>Quay Lì Xì Ngay</strong> bên trái
                    để rinh mã giảm giá tới 500.000₫.
                  </p>
                </div>
              ) : (
                <div className="voucher-list">
                  {myVouchers.map((v) => {
                    const isUsed = Boolean(v.is_used || v.used || v.status === 'used');
                    const isActive = activeVoucherCode === v.code;
                    return (
                      <article
                        key={v.code}
                        className={`voucher-ticket ${isUsed ? 'is-used' : ''} ${isActive ? 'is-active' : ''}`}
                      >
                        <div className="voucher-ticket-top">
                          <span className="voucher-code-mono">{v.code}</span>
                          <span className={`voucher-status ${isUsed ? 'used' : 'ready'}`}>
                            {isUsed ? 'Đã dùng' : 'Sẵn dùng'}
                          </span>
                        </div>
                        <div className="voucher-ticket-benefit">{formatVoucherBenefit(v)}</div>
                        <div className="voucher-ticket-cond">{formatVoucherCondition(v)}</div>
                        <div className="voucher-ticket-actions">
                          <button
                            type="button"
                            className="voucher-copy-link"
                            onClick={() => handleCopy(v.code)}
                          >
                            {copiedCode === v.code ? <Check size={13} /> : <Copy size={13} />}
                            <span>{copiedCode === v.code ? 'Đã chép' : 'Chép'}</span>
                          </button>
                          <button
                            type="button"
                            className={`voucher-use-btn ${isActive ? 'selected' : ''}`}
                            disabled={isUsed}
                            onClick={() => onApplyVoucher?.(v.code, false)}
                          >
                            {isUsed ? 'Đã dùng' : isActive ? 'Đã chọn' : 'Dùng ngay'}
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="wallet-group">
              <div className="wallet-group-head">
                <div className="wallet-group-title">
                  <Ticket size={16} />
                  <h3>Mã Lì Xì Khai Xuân</h3>
                </div>
                <span className="wallet-count">{publicVouchers.length}</span>
              </div>

              <div className="voucher-list">
                {publicVouchers.map((v) => {
                  const isActive = activeVoucherCode === v.code;
                  return (
                    <article
                      key={v.code}
                      className={`voucher-ticket voucher-ticket-public ${isActive ? 'is-active' : ''}`}
                    >
                      <div className="voucher-ticket-top">
                        <span className="voucher-code-mono">{v.code}</span>
                        <span className="voucher-tag-tet">Tết 2027</span>
                      </div>
                      <div className="voucher-ticket-benefit">{formatVoucherBenefit(v)}</div>
                      <div className="voucher-ticket-cond">{formatVoucherCondition(v)}</div>
                      <div className="voucher-ticket-actions">
                        <button
                          type="button"
                          className="voucher-copy-link"
                          onClick={() => handleCopy(v.code)}
                        >
                          {copiedCode === v.code ? <Check size={13} /> : <Copy size={13} />}
                          <span>{copiedCode === v.code ? 'Đã chép' : 'Chép'}</span>
                        </button>
                        <button
                          type="button"
                          className={`voucher-use-btn ${isActive ? 'selected' : ''}`}
                          onClick={() => onApplyVoucher?.(v.code, false)}
                        >
                          {isActive ? 'Đã chọn' : 'Áp mã'}
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
