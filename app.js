/* ============================================================================
   MORSE HAND · Trí tuệ nhân tạo chạy hoàn toàn trong trình duyệt
   ----------------------------------------------------------------------------
   PHẦN 0.  Bảng mã Morse, tham chiếu DOM, hằng số & trạng thái
   PHẦN 1.  Nhận diện "chạm ngón cái" — k-NN (5 nhãn) + hình học dự phòng
   PHẦN 2.  A* Search — gợi ý / tự sửa lỗi mã Morse trên cây nhị phân
   PHẦN 3.  Máy trạng thái chạm (tap / double-tap / hold) & bộ đệm Morse
   PHẦN 4.  MediaPipe Hands + camera (tối ưu canvas & độ phân giải)
   PHẦN 5.  Gắn sự kiện giao diện

   MÔ HÌNH THAO TÁC (4 ngón chức năng chạm ngón cái):
     • Ngón trỏ  chạm ngón cái  → dấu chấm  (.)
     • Ngón giữa chạm ngón cái  → dấu gạch  (-)
     • Ngón áp út chạm 1 lần    → chốt từ (dịch cụm tín hiệu hiện tại)
                   chạm 2 lần   → dấu cách (chốt từ + thêm khoảng trắng)
     • Ngón út   chạm 1 lần     → xoá (lùi 1 tín hiệu / 1 ký tự)
                 chạm giữ      → xoá tất cả (clear)
   ========================================================================== */

/* ============================================================================
   PHẦN 0 · BẢNG MÃ MORSE
   Mỗi khoá là một chuỗi tín hiệu ('.' = chấm, '-' = gạch), giá trị là ký tự.
   Bảng này chính là "từ điển" mà cây nhị phân Morse ở PHẦN 2 biểu diễn.
   ========================================================================== */
const MORSE = {
  '.-': 'A', '-...': 'B', '-.-.': 'C', '-..': 'D', '.': 'E', '..-.': 'F',
  '--.': 'G', '....': 'H', '..': 'I', '.---': 'J', '-.-': 'K', '.-..': 'L',
  '--': 'M', '-.': 'N', '---': 'O', '.--.': 'P', '--.-': 'Q', '.-.': 'R',
  '...': 'S', '-': 'T', '..-': 'U', '...-': 'V', '.--': 'W', '-..-': 'X',
  '-.--': 'Y', '--..': 'Z', '-----': '0', '.----': '1', '..---': '2',
  '...--': '3', '....-': '4', '.....': '5', '-....': '6', '--...': '7',
  '---..': '8', '----.': '9',
  '.-.-.-': '.', '--..--': ',', '..--..': '?', '-.-.--': '!'
};

/* --- Tham chiếu DOM ------------------------------------------------------- */
const video = document.querySelector('#inputVideo');
const canvas = document.querySelector('#outputCanvas');
const ctx = canvas.getContext('2d');
const startButton = document.querySelector('#startButton');
const badge = document.querySelector('#gestureBadge');
const statusEl = document.querySelector('#cameraStatus');
const modeBadge = document.querySelector('#modeBadge');
const morseEl = document.querySelector('#morseInput');
const textEl = document.querySelector('#decodedText');
const hint = document.querySelector('#lastSignal');
const suggestionsEl = document.querySelector('#suggestions');
const trainerModeEl = document.querySelector('#trainerMode');
const trainerStatusEl = document.querySelector('#trainerStatus');
const actionFlash = document.querySelector('#actionFlash');
const fingerItems = [...document.querySelectorAll('.finger-item')];
const holdFill = document.querySelector('#holdFill');
const gateSlider = document.querySelector('#pinchGate');
const gateValue = document.querySelector('#pinchGateValue');
const soundToggle = document.querySelector('#soundToggle');
const featureModeSelect = document.querySelector('#featureMode');
const useDepthInput = document.querySelector('#useDepth');
const debugLineEl = document.querySelector('#debugLine');
const rotateExpectedEl = document.querySelector('#rotateExpected');
const rotateTestBtn = document.querySelector('#rotateTest');
const rotateResultEl = document.querySelector('#rotateResult');
const inputModeButtons = [...document.querySelectorAll('.mode-option')];
const scanPanelEl = document.querySelector('#scanPanel');
const scanBreadcrumbEl = document.querySelector('#scanBreadcrumb');
const scanHintEl = document.querySelector('#scanHint');
const scanGridEl = document.querySelector('#scanGrid');
const scanSuggestToggle = document.querySelector('#scanSuggestToggle');
const morseRowEl = document.querySelector('.morse-row');
const suggestRowEl = document.querySelector('.suggest-row');
const fallbackActionsEl = document.querySelector('.actions');
const demoButton = document.querySelector('#demoButton');
const demoOverlayEl = document.querySelector('#demoOverlay');
const morseChartEl = document.querySelector('#morseChart');
const morseChartDetailsEl = document.querySelector('#morseChartDetails');
const guideDialog = document.querySelector('#guideDialog');
const guideButton = document.querySelector('#guideButton');
const guideClose = document.querySelector('#guideClose');

/* --- Trạng thái toàn cục -------------------------------------------------- */
let code = '';               // chuỗi Morse đang nhập dở (ví dụ ".-.")
let text = '';               // văn bản đã dịch
let currentLandmarks = null; // 21 landmark của khung hình mới nhất
let currentHand = null;      // 'Left' | 'Right' từ multiHandedness của MediaPipe
let lastDetection = null;    // kết quả nhận diện của khung hình mới nhất

/* --- Chế độ nhập: Morse (mặc định) hoặc bàn phím quét ------------------- */
const INPUT_MODE_KEY = 'morseHand.inputMode.v1';
const SCAN_SUGGEST_KEY = 'morseHand.scanSuggest.v1';
const SCAN_IDLE_MS = 8000;   // quá 8 giây không chạm → tự về cấp 1
const SCAN_ORDER = ['index', 'middle', 'ring', 'pinky'];

/**
 * Bố cục bàn phím quét (dữ liệu thuần tuý — đổi bố cục không phải sửa logic).
 * Cấp 2 dùng đúng thứ tự ngón: Trỏ = ô 1, Giữa = ô 2, Áp út = ô 3, Út = ô 4.
 * Ô 1 chữ chốt ngay ở lần chạm thứ 2; ô 2 chữ mở cấp 3 (Trỏ = chữ đầu, Giữa = chữ sau).
 */
const SCAN_LAYOUTS = {
  alphabet: {
    index:  [['A', 'B'], ['C', 'D'], ['E'], ['F', 'G']],
    middle: [['H', 'I'], ['J', 'K'], ['L', 'M'], ['N']],
    ring:   [['O'], ['P', 'Q'], ['R', 'S'], ['T', 'U']],
    pinky:  [['V'], ['W'], ['X', 'Y'], ['Z']]
  },
  // Bố cục dự phòng: dồn chữ phổ biến vào Trỏ/Giữa, 6 ô 1 chữ cho 6 chữ hay dùng.
  // Thay bằng ?scanLayout=freq mà không cần sửa logic.
  freq: {
    index:  [['E'], ['T'], ['A'], ['O']],
    middle: [['I'], ['N'], ['S', 'H'], ['R', 'D']],
    ring:   [['L', 'U'], ['C', 'M'], ['F', 'W'], ['G', 'Y']],
    pinky:  [['P', 'B'], ['V', 'K'], ['J', 'X'], ['Q', 'Z']]
  }
};
const scanLayoutName = new URLSearchParams(location.search).get('scanLayout') === 'freq'
  ? 'freq'
  : 'alphabet';
const SCAN_LAYOUT = SCAN_LAYOUTS[scanLayoutName];

let inputMode = localStorage.getItem(INPUT_MODE_KEY) === 'scan' ? 'scan' : 'morse';
const scan = { level: 1, group: null, leaf: null, lastAt: 0, note: '' };
let demoMode = false;

const CANVAS_W = 640;            // độ phân giải xử lý mong muốn
const CANVAS_H = 480;
const STABLE_FRAMES = 2;         // số khung hình liên tiếp để xác nhận 1 cử chỉ
const HOLD_RING_MS = 450;        // giữ ngón áp út bao lâu thì thành "dấu cách"
const HOLD_PINKY_MS = 650;       // giữ ngón út bao lâu thì kích hoạt "clear"
const SIGNAL_GAP_MS = 90;        // chống dội tín hiệu trong cùng một khung hình

/* ============================================================================
   PHẦN 1 · NHẬN DIỆN CHẠM NGÓN CÁI
   ----------------------------------------------------------------------------
   Mỗi khung hình, ta cần trả lời: "ngón chức năng nào đang chạm ngón cái?"
   với 5 nhãn: 'index' | 'middle' | 'ring' | 'pinky' | 'neutral'.

   Có 2 đường suy luận:
     (A) k-NN trên vector đặc trưng — học trực tiếp từ mẫu người dùng thu thập ở
         bảng TRAINER. Đây là đường chính khi MỖI nhãn đã có ≥ MIN_PER_LABEL mẫu
         (k hiệu dụng = min(K_NEIGHBORS, số mẫu ít nhất của một nhãn)).
     (B) Hình học dự phòng — so tỷ lệ khoảng cách (đầu ngón cái ↔ đầu ngón i)
         chia cho kích thước lòng bàn tay. Tỷ lệ nhỏ ⇒ hai đầu ngón đang chạm.

   Cả hai đường đều bị "cổng hình học" (geometric gate) kiểm tra lại: k-NN chỉ
   được tin khi ngón nó đoán thật sự ở gần ngón cái. Nhờ vậy k-NN không thể
   kích hoạt lệnh khi bàn tay đang mở.
   ========================================================================== */

const K_NEIGHBORS = 5;      // số láng giềng k tối đa
const MIN_PER_LABEL = 3;    // số mẫu tối thiểu cho MỖI nhãn để bật k-NN
const EPSILON = 1e-6;       // epsilon chống chia cho 0 trong trọng số 1/(d+ε)
const LABELS = ['index', 'middle', 'ring', 'pinky', 'neutral'];
const LABEL_NAMES = { index: 'Trỏ', middle: 'Giữa', ring: 'Áp út', pinky: 'Út', neutral: 'Chờ' };
const STORAGE_KEY = 'morseHand.knnSamples.v3';       // v3: lưu landmark thô
const LEGACY_KEY = 'morseHand.knnSamples.v2';        // dữ liệu vector cũ (không dùng được)
const MODE_KEY = 'morseHand.featureMode.v1';
const DEPTH_KEY = 'morseHand.useDepth.v1';
const FEATURE_MODES = ['rel12', 'canon42', 'canon63'];
const FEATURE_MODE_NAMES = {
  rel12: 'Ổn định khi xoay tay',
  canon42: 'Hình dạng bàn tay (2D)',
  canon63: 'Hình dạng bàn tay (3D)'
};
const GATE_KEY = 'morseHand.pinchGate.v1';
const SOUND_KEY = 'morseHand.sound.v1';
const MAX_PER_LABEL = 120;  // giới hạn mẫu mỗi nhãn để localStorage không phình

/** 4 ngón chức năng + ngón cái (landmark 4) làm "nút bấm". */
const FINGERS = [
  { key: 'index',  tip: 8,  name: 'Trỏ',   glyph: '●', action: 'chấm',      mult: 1.00, freq: 880 },
  { key: 'middle', tip: 12, name: 'Giữa',  glyph: '━', action: 'gạch',      mult: 1.05, freq: 640 },
  { key: 'ring',   tip: 16, name: 'Áp út', glyph: '↵', action: 'chốt từ',   mult: 1.30, freq: 760 },
  { key: 'pinky',  tip: 20, name: 'Út',    glyph: '⌫', action: 'xoá',       mult: 1.60, freq: 480 }
];
const FINGER_BY_KEY = Object.fromEntries(FINGERS.map((f) => [f.key, f]));

/* --- Đơn vị toạ độ & hệ trục bàn tay ------------------------------------- */

/**
 * Tỷ lệ khung hình: landmark.x chuẩn hoá theo chiều rộng, .y theo chiều cao,
 * nên phải nhân x (và z) với aspect để mọi khoảng cách cùng một đơn vị.
 */
function getAspect() {
  return (video.videoWidth || CANVAS_W) / (video.videoHeight || CANVAS_H) || 1;
}

/** Chuẩn hoá 1 landmark: chấp nhận cả object {x,y,z} và mảng [x,y,z] (mẫu lưu). */
function lmXYZ(p) {
  return Array.isArray(p) ? { x: p[0], y: p[1], z: p[2] || 0 } : { x: p.x, y: p.y, z: p.z || 0 };
}

/** Đưa landmark về đơn vị thống nhất: [x·aspect, y, z·aspect] (mục 3.1). */
function toUnits(landmarks, aspect = getAspect(), useZ = true) {
  const out = new Array(landmarks.length);
  for (let i = 0; i < landmarks.length; i++) {
    const p = lmXYZ(landmarks[i]);
    out[i] = [p.x * aspect, p.y, useZ ? p.z * aspect : 0];
  }
  return out;
}

/** Tay dùng để lật trục w nhằm đưa cả hai tay về cùng một hệ thuận. */
const FLIP_HAND = 'Left';

/**
 * Hệ trục bàn tay (mục 3.2):
 *   u = normalize(P5 − P0)                  trục dọc bàn tay
 *   w = normalize((P17−P0) − proj_u(...))   trục ngang trong mặt phẳng lòng bàn tay
 *   v = cross(u, w)                         pháp tuyến lòng bàn tay
 * `hand === FLIP_HAND` thì lật dấu w để tay trái/phải cùng một hệ.
 */
function handBasis(units, hand) {
  const o = units[0];
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const len = (a) => Math.hypot(a[0], a[1], a[2]);

  const uRaw = sub(units[5], o);
  const lu = len(uRaw);
  if (lu < 1e-6) return null;
  const u = uRaw.map((x) => x / lu);

  const t = sub(units[17], o);
  const proj = dot(t, u);
  const wRaw = [t[0] - proj * u[0], t[1] - proj * u[1], t[2] - proj * u[2]];
  const lw = len(wRaw);
  if (lw < 1e-6) return null;
  let w = wRaw.map((x) => x / lw);
  if (hand === FLIP_HAND) w = w.map((x) => -x);

  const v = [
    u[1] * w[2] - u[2] * w[1],
    u[2] * w[0] - u[0] * w[2],
    u[0] * w[1] - u[1] * w[0]
  ];
  return { o, u, w, v };
}

/**
 * Canonical pose (mục 3.2): chiếu 21 điểm lên hệ trục bàn tay rồi chia dMax.
 *   - dims = 63: 3 thành phần (u, w, v) mỗi điểm → 63 chiều.
 *   - dims = 42: chỉ (u, w) mỗi điểm → 42 chiều.
 * `useDepth = false` ⇒ đặt z = 0 trước khi tính (canon63 rơi về canon42).
 */
function extractCanonical(landmarks, hand, dims, useDepth = true, aspect = getAspect()) {
  if (!landmarks || landmarks.length < 21) return null;

  const units = toUnits(landmarks, aspect, useDepth);
  const basis = handBasis(units, hand);
  if (!basis) return null;
  const { o, u, w, v } = basis;

  const rel = units.map((p) => [p[0] - o[0], p[1] - o[1], p[2] - o[2]]);
  let dMax = 0;
  for (const p of rel) {
    const d = Math.hypot(p[0], p[1], p[2]);
    if (d > dMax) dMax = d;
  }
  if (dMax < 1e-6) return null;

  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const perPoint = dims === 63 ? 3 : 2;
  const vector = new Array(21 * perPoint);
  for (let i = 0; i < 21; i++) {
    const p = rel[i];
    vector[i * perPoint] = dot(p, u) / dMax;
    vector[i * perPoint + 1] = dot(p, w) / dMax;
    if (perPoint === 3) vector[i * perPoint + 2] = dot(p, v) / dMax;
  }
  return vector;
}

/**
 * Đặc trưng quan hệ 12 chiều (mục 3.3) — luôn dùng 2D (x·aspect, y), không dùng z:
 *   1–4 : 4 tỉ lệ ‖P4 − P_{8,12,16,20}‖ / palm
 *   5–7 : 3 khoảng cách đầu ngón kề nhau / palm
 *   8–11: 4 góc gập tại PIP (chia π để về [0, 1])
 *   12  : ‖P4 − P5‖ / palm  (độ mở ngón cái)
 */
function extractRelational(landmarks, aspect = getAspect()) {
  if (!landmarks || landmarks.length < 21) return null;

  const p = landmarks.map((l) => {
    const q = lmXYZ(l);
    return [q.x * aspect, q.y];
  });
  const palm = Math.hypot(p[9][0] - p[0][0], p[9][1] - p[0][1]);
  if (palm < 1e-6) return null;
  const dist = (a, b) => Math.hypot(p[a][0] - p[b][0], p[a][1] - p[b][1]);

  const out = [];
  for (const tip of [8, 12, 16, 20]) out.push(dist(4, tip) / palm);              // 1–4
  for (const [a, b] of [[8, 12], [12, 16], [16, 20]]) out.push(dist(a, b) / palm); // 5–7
  for (const [mcp, pip, tip] of [[5, 6, 8], [9, 10, 12], [13, 14, 16], [17, 18, 20]]) {
    const ax = p[mcp][0] - p[pip][0], ay = p[mcp][1] - p[pip][1];
    const bx = p[tip][0] - p[pip][0], by = p[tip][1] - p[pip][1];
    const den = (Math.hypot(ax, ay) * Math.hypot(bx, by)) || EPSILON;
    const cos = Math.max(-1, Math.min(1, (ax * bx + ay * by) / den));
    out.push(Math.acos(cos) / Math.PI);                                          // 8–11
  }
  out.push(dist(4, 5) / palm);                                                   // 12
  return out;
}

/** Vector đặc trưng theo chế độ: 'rel12' | 'canon42' | 'canon63'. */
function extractFeatures(landmarks, hand, mode = featureMode, aspect = getAspect(), depth = useDepth) {
  if (mode === 'canon63') return extractCanonical(landmarks, hand, 63, depth, aspect);
  if (mode === 'canon42') return extractCanonical(landmarks, hand, 42, depth, aspect);
  return extractRelational(landmarks, aspect);
}

/** Khoảng cách Euclidean trong không gian vector đặc trưng. */
function euclideanDistance(a, b) {
  if (!a || !b || a.length !== b.length) return Infinity;
  let sum = 0;
  for (let j = 0; j < a.length; j++) {
    const diff = a[j] - b[j];
    sum += diff * diff;
  }
  return Math.sqrt(sum);
}

/* --- Bộ dữ liệu mẫu (lưu bền trong localStorage) ------------------------- */

/**
 * Bộ mẫu được cache trong bộ nhớ: detectTouchTarget() chạy ~30 lần/giây nên
 * không thể JSON.parse localStorage mỗi khung hình. Cache bị xoá mỗi khi ghi.
 * Mẫu lưu dạng landmark thô { label, lm: [[x,y,z]×21], hand, aspect } nên đổi
 * featureMode không phải thu lại mẫu; vector được tính & cache riêng.
 */
let sampleCache = null;
let sampleVersion = 0;
let vectorCache = { key: '', items: [] };
let legacyV2Count = 0;

/** Đọc bộ dữ liệu mẫu (đã cache) từ localStorage. */
function loadSamples() {
  if (sampleCache) return sampleCache;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    sampleCache = Array.isArray(parsed)
      ? parsed.filter(
          (s) => s && LABELS.includes(s.label) && Array.isArray(s.lm) && s.lm.length >= 21
        )
      : [];
  } catch (e) {
    console.warn('Không đọc được mẫu k-NN:', e);
    sampleCache = [];
  }

  try {
    const legacy = JSON.parse(localStorage.getItem(LEGACY_KEY) || '[]');
    legacyV2Count = Array.isArray(legacy) ? legacy.length : 0;
  } catch (e) {
    legacyV2Count = 0;
  }
  return sampleCache;
}

/** Ghi bộ dữ liệu mẫu xuống localStorage. */
function saveSamples(samples) {
  sampleCache = samples;
  sampleVersion++;
  vectorCache = { key: '', items: [] };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(samples));
  } catch (e) {
    console.warn('Không lưu được mẫu k-NN:', e);
  }
}

/** Vector hoá toàn bộ mẫu theo featureMode + useDepth hiện tại (cache theo khoá). */
function sampleVectors(samples = loadSamples()) {
  const key = `${featureMode}|${useDepth ? 'z' : '2d'}|${sampleVersion}|${samples.length}`;
  if (vectorCache.key === key) return vectorCache.items;

  const items = [];
  for (const s of samples) {
    const v = extractFeatures(s.lm, s.hand, featureMode, s.aspect || getAspect(), useDepth);
    if (v) items.push({ label: s.label, v });
  }
  vectorCache = { key, items };
  return items;
}

/** Đổi chế độ đặc trưng / z ⇒ phải tính lại vector từ landmark thô. */
function invalidateVectorCache() {
  vectorCache = { key: '', items: [] };
}

/** Đếm số mẫu theo từng nhãn. */
function sampleCounts(samples) {
  const counts = {};
  for (const l of LABELS) counts[l] = 0;
  for (const s of samples) if (counts[s.label] !== undefined) counts[s.label]++;
  return counts;
}

/** Đã đủ MIN_PER_LABEL mẫu cho CẢ 5 nhãn chưa. */
function labelsReady(counts = sampleCounts(loadSamples())) {
  return LABELS.every((l) => (counts[l] || 0) >= MIN_PER_LABEL);
}

/** k hiệu dụng = min(K_NEIGHBORS, số mẫu ít nhất của một nhãn). */
function effectiveK(samples = loadSamples()) {
  const counts = sampleCounts(samples);
  const minCount = Math.min(...LABELS.map((l) => counts[l] || 0));
  return Math.min(K_NEIGHBORS, minCount);
}

/** Danh sách nhãn còn thiếu mẫu, dạng "Chờ×2, Út×1". */
function missingLabels(samples = loadSamples()) {
  const counts = sampleCounts(samples);
  return LABELS
    .filter((l) => (counts[l] || 0) < MIN_PER_LABEL)
    .map((l) => `${LABEL_NAMES[l]}×${MIN_PER_LABEL - (counts[l] || 0)}`)
    .join(', ');
}

/** Chế độ hiện tại: 'knn' khi MỖI nhãn có ≥ MIN_PER_LABEL mẫu, ngược lại 'heuristic'. */
function currentMode(samples = loadSamples()) {
  return labelsReady(sampleCounts(samples)) ? 'knn' : 'heuristic';
}

/**
 * Thu thập 1 mẫu huấn luyện từ khung hình hiện tại.
 * Mẫu lưu dạng landmark thô { label, lm: number[21][3], hand, aspect } để có thể
 * đổi featureMode mà không cần thu lại; vector chỉ dùng để kiểm tra hợp lệ.
 */
function addSample(label) {
  if (!currentLandmarks) {
    trainerStatusEl.textContent = '⚠️ Chưa thấy bàn tay — hãy đưa tay vào khung hình.';
    return;
  }
  const aspect = getAspect();
  const vector = extractFeatures(currentLandmarks, currentHand, featureMode, aspect, useDepth);
  if (!vector) {
    trainerStatusEl.textContent = '⚠️ Không đọc được tư thế tay, thử lại.';
    return;
  }

  const samples = loadSamples();
  if (samples.filter((s) => s.label === label).length >= MAX_PER_LABEL) {
    trainerStatusEl.textContent = `Đã đạt giới hạn ${MAX_PER_LABEL} mẫu cho "${LABEL_NAMES[label]}".`;
    return;
  }

  samples.push({
    label,
    lm: currentLandmarks.slice(0, 21).map((p) => [
      Math.round(p.x * 1e5) / 1e5,
      Math.round(p.y * 1e5) / 1e5,
      Math.round((p.z || 0) * 1e5) / 1e5
    ]),
    hand: currentHand || null,
    aspect: Math.round(aspect * 1000) / 1000
  });
  saveSamples(samples);
  renderTrainer();

  const mode = currentMode(samples);
  if (mode === 'knn') {
    trainerStatusEl.textContent =
      `Đã lưu mẫu "${LABEL_NAMES[label]}". Đã đủ mẫu — máy dùng cách nhận diện đã hiệu chỉnh.`;
  } else {
    const missing = missingLabels(samples);
    trainerStatusEl.textContent =
      `Đã lưu mẫu "${LABEL_NAMES[label]}". Cần ít nhất ${MIN_PER_LABEL} mẫu cho mỗi cử chỉ` +
      (missing ? ` — còn thiếu: ${missing}.` : '.');
  }
}

/* --- Hình học: khoảng cách "đầu ngón cái ↔ đầu ngón i" ------------------- */

/**
 * Tỷ lệ chạm của 4 ngón so với kích thước lòng bàn tay:
 *
 *     r_i = ‖tip_ngón_cái − tip_ngón_i‖ / ‖cổ tay − khớp gốc ngón giữa‖
 *
 * Chia cho kích thước lòng bàn tay giúp đại lượng bất biến với khoảng cách
 * camera. Hai đầu ngón chạm nhau cho r_i nhỏ (≈ 0.05–0.35); bàn tay mở cho
 * r_i lớn (≥ 0.6). Toạ độ được nhân theo tỷ lệ khung hình để khoảng cách
 * không bị méo bởi video 4:3.
 */
function fingerRatios(landmarks) {
  const aspect = (video.videoWidth || CANVAS_W) / (video.videoHeight || CANVAS_H);
  const px = (p) => p.x * aspect;
  const wrist = landmarks[0];
  const mid = landmarks[9];
  const palm = Math.hypot(px(mid) - px(wrist), mid.y - wrist.y) || EPSILON;
  const thumb = landmarks[4];

  const ratios = {};
  for (const f of FINGERS) {
    const tip = landmarks[f.tip];
    ratios[f.key] = Math.hypot(px(tip) - px(thumb), tip.y - thumb.y) / palm;
  }
  return ratios;
}

/** Ngưỡng chạm (đã nhân hệ số "với tới" riêng cho từng ngón). */
function gateFor(fingerKey) {
  return pinchGate * FINGER_BY_KEY[fingerKey].mult;
}

/**
 * Phân loại cử chỉ bằng k-NN có trọng số nghịch đảo khoảng cách.
 *
 *   1. v = extractFeatures(landmarks, hand)                → rel12 / canon42 / canon63
 *   2. Nếu chưa đủ MIN_PER_LABEL mẫu cho mỗi nhãn → bỏ qua (dùng hình học dự phòng)
 *   3. d_i = euclideanDistance(v, sample_i)
 *   4. lấy k = min(K_NEIGHBORS, số mẫu ít nhất của một nhãn) mẫu gần nhất
 *   5. w_i = 1 / (d_i + ε) ;  score[label] = Σ w_i
 *   6. nhãn = argmax score ; confidence = score / Σ score
 */
function classifyWithKNN(landmarks, samples = loadSamples()) {
  const vector = extractFeatures(landmarks, currentHand, featureMode, getAspect(), useDepth);
  if (!vector) return null;

  const counts = sampleCounts(samples);
  if (!labelsReady(counts)) return null;
  const k = effectiveK(samples);

  const scored = sampleVectors(samples)
    .map((s) => ({ label: s.label, distance: euclideanDistance(vector, s.v) }))
    .filter((s) => Number.isFinite(s.distance))
    .sort((a, b) => a.distance - b.distance);

  if (scored.length < k) return null;

  const neighbors = scored.slice(0, k);
  const votes = {};
  for (const l of LABELS) votes[l] = 0;
  let total = 0;
  for (const n of neighbors) {
    if (votes[n.label] === undefined) continue;
    const w = 1 / (n.distance + EPSILON);
    votes[n.label] += w;
    total += w;
  }

  let label = 'neutral';
  let best = -Infinity;
  for (const l of LABELS) {
    if (votes[l] > best) { best = votes[l]; label = l; }
  }

  return { label, source: 'knn', confidence: total > 0 ? best / total : 0, neighbors, nearest: scored[0].distance };
}

/**
 * Kết hợp k-NN + cổng hình học để quyết định ngón nào đang chạm ngón cái.
 * @returns {{label:string, source:'knn'|'heuristic', confidence:number,
 *            ratios:Object<string,number>}}
 */
function detectTouchTarget(landmarks) {
  const ratios = fingerRatios(landmarks);
  const samples = loadSamples();

  // --- (B) Hình học dự phòng: chọn ngón có tỷ lệ chạm nhỏ nhất ------------
  let geoBest = null;
  let geoScore = Infinity;
  for (const f of FINGERS) {
    const limit = gateFor(f.key);
    if (ratios[f.key] < limit) {
      const score = ratios[f.key] / limit;   // càng nhỏ càng "chạm chắc"
      if (score < geoScore) { geoScore = score; geoBest = f.key; }
    }
  }

  // --- (A) k-NN: chỉ tin khi ngón được đoán thật sự gần ngón cái ----------
  if (labelsReady(sampleCounts(samples))) {
    const knn = classifyWithKNN(landmarks, samples);
    if (knn) {
      if (knn.label !== 'neutral' && knn.confidence >= 0.45 &&
          ratios[knn.label] < gateFor(knn.label) * 1.6) {
        return { label: knn.label, source: 'knn', confidence: knn.confidence, ratios, nearest: knn.nearest };
      }
      // k-NN đoán "neutral" ⇒ chỉ nhận chạm khi hình học rất rõ ràng
      if (knn.label === 'neutral' && geoBest && geoScore < 0.55) {
        return { label: geoBest, source: 'knn', confidence: knn.confidence, ratios, nearest: knn.nearest };
      }
      return { label: 'neutral', source: 'knn', confidence: knn.confidence, ratios, nearest: knn.nearest };
    }
  }

  return {
    label: geoBest || 'neutral',
    source: 'heuristic',
    confidence: geoBest ? 1 - Math.min(1, geoScore) : 0,
    ratios,
    nearest: null
  };
}

/* ============================================================================
   PHẦN 2 · A* SEARCH TRÊN CÂY NHỊ PHÂN MORSE
   ----------------------------------------------------------------------------
     • Trạng thái = một chuỗi tín hiệu (tiền tố của mã Morse).
     • Trạng thái đầu = "" (gốc cây).
     • Sinh trạng thái kế: nối thêm '.' (nhánh trái) hoặc '-' (nhánh phải).
     • Độ sâu tối đa = 6 (mã dài nhất trong bảng: 6 tín hiệu — số & dấu câu).
     • Trạng thái đích = một node có trong từ điển MORSE.
     • Xếp hạng cuối: ký tự khớp chính xác (distance = 0) luôn hạng 1; các kết
       quả còn lại xếp theo distance + LAMBDA_FREQ · charCost (tần suất/bigram).

   Hàm đánh giá:  f(n) = g(n) + h(n)
     • g(n) = độ sâu của node n (chi phí thực đã đi, mỗi cạnh = 1).
     • h(n) = Levenshtein(n.code, code) — số phép chèn/xoá/thay thế tối thiểu
              để biến chuỗi tại node thành chuỗi người dùng đang nhập.
   ========================================================================== */

const MAX_DEPTH = 6;

/**
 * Khoảng cách chỉnh sửa Levenshtein giữa hai chuỗi (quy hoạch động, O(m·n)).
 */
function levenshtein(a, b) {
  a = a || '';
  b = b || '';
  const m = a.length;
  const n = b.length;

  let prev = new Array(n + 1);
  let curr = new Array(n + 1);
  for (let j = 0; j <= n; j++) prev[j] = j;

  for (let i = 1; i <= m; i++) {
    curr[0] = i;
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(
        prev[j] + 1,
        curr[j - 1] + 1,
        prev[j - 1] + cost
      );
    }
    const tmp = prev;
    prev = curr;
    curr = tmp;
  }
  return prev[n];
}

/** Độ dài tiền tố chung của hai chuỗi (dùng để phá hoà khi xếp hạng). */
function commonPrefixLength(a, b) {
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  return i;
}

/* --- Mô hình tần suất chữ (unigram + bigram) ------------------------------
   Danh sách ~350 từ tiếng Việt không dấu phổ biến (IN HOA, đ→D), dựng bảng
   unigram + bigram một lần lúc load. Làm mượt Laplace α = 0,5; ký hiệu bắt
   đầu từ là ' ' (dấu cách).
   ------------------------------------------------------------------------- */

const WORD_LIST = `
AN ANH AO BA BAI BAN BAO BAY BE BEN BI BIEN BIET BINH BO BON BONG BUOI
CA CAI CAO CAT CAU CHA CHAC CHAM CHAN CHAO CHAU CHE CHI CHIA CHIEU CHO CHONG CHU CHUA CHUNG CHUYEN
CO CON CONG CU CUA CUC CUNG CUOI CUOC
DA DAI DAN DANG DAO DAT DAU DAY DE DEM DEN DEP DI DICH DIEU DINH DO DOI DONG DU DUNG DUOC DUA DUC
EM
GA GAI GAN GAP GAO GIA GIAI GIAN GIAO GIO GIONG GIUA GOI GON GUI
HA HAI HAM HANH HAT HAY HE HEN HET HIEU HINH HOA HOAT HOC HOI HON HONG HUONG
KHA KHI KHONG KHOA KIA KIM
LA LAI LAM LAN LANG LAO LAU LE LEN LIEN LO LOAI LONG LUA LUAN LUON LUONG
MA MAI MANG MANH MAU MAY ME MEN MEO MI MIA MIENG MINH MO MOI MOM MONG MOT MUA MUI MUNG MUON
NA NAM NANG NAO NAY NE NEN NGAN NGHI NGHIA NGO NGOAI NGON NGUOI NHAC NHA NHAN NHAT NHE NHIEU NHO NHUNG NHU NOI NONG NU NUOC
ONG
PHAI PHAN PHAP PHI PHIM PHO PHONG PHU
QUA QUAN QUANG QUAY QUEN QUY QUYET
RA RANG RAU RAY REN RIENG ROI RONG RUOI
SA SACH SAI SAO SAU SE SEN SI SONG SU SUA SUONG
TA TAI TAM TAN TANG TAO TAP TAT TAY TE TEM TEN TEP THA THAI THAM THAN THANG THAO THAT THAY THE THEM THI THICH THIEU THO THOI THONG THU THUA THUONG
TI TIA TIEN TIENG TIM TIN TINH TO TOI TOM TON TONG TRA TRAI TRANG TRE TREN TRONG TRU TRUA TRUC TRUNG TU TUA TUAN TUC TUI TUNG TUOI TUONG
UONG UOT
VA VAI VAN VANG VAO VE VEN VET VI VIA VIEC VIEN VIET VINH VO VOI VON VONG VUA VUI VUNG VUON
XA XANH XE XEM XIN XOAI XONG XUA XUAN XUNG YEU
CHIN MUOI
`.trim().split(/\s+/);

const ALPHA_LAPLACE = 0.5;   // làm mượt Laplace
const VOCAB_SIZE = 26;       // A–Z
const LAMBDA_FREQ = 0.6;     // trọng số chi phí tần suất trong xếp hạng A*
const LAMBDA_BIGRAM = 0.6;   // λ riêng cho nhánh bigram (mặc định bằng LAMBDA_FREQ)
const P_DIGIT = 0.0008;      // xác suất cố định cho chữ số
const P_PUNCT = 0.002;       // xác suất cố định cho dấu câu

const LANG = {
  uni: Object.create(null),        // count[c]
  bi: Object.create(null),         // count[prev + c]
  prevTotal: Object.create(null),  // count[prev]
  total: 0
};

(function buildLanguageModel() {
  const seen = new Set();
  for (const raw of WORD_LIST) {
    const word = raw.toUpperCase();
    if (!word || seen.has(word) || !/^[A-Z]+$/.test(word)) continue;
    seen.add(word);
    let prev = ' ';                  // ký hiệu bắt đầu từ
    for (const c of word) {
      LANG.uni[c] = (LANG.uni[c] || 0) + 1;
      LANG.bi[prev + c] = (LANG.bi[prev + c] || 0) + 1;
      LANG.prevTotal[prev] = (LANG.prevTotal[prev] || 0) + 1;
      LANG.total++;
      prev = c;
    }
  }
})();

/** P(c) có làm mượt; dùng bigram P(c | prev) khi prev là ' ' hoặc chữ cái đã biết. */
function letterProbability(c, prev) {
  const isLetter = prev >= 'A' && prev <= 'Z';
  const useBigram = prev === ' ' || (isLetter && LANG.prevTotal[prev]);
  if (useBigram) {
    const num = (LANG.bi[prev + c] || 0) + ALPHA_LAPLACE;
    const den = (LANG.prevTotal[prev] || 0) + ALPHA_LAPLACE * VOCAB_SIZE;
    return num / den;
  }
  const num = (LANG.uni[c] || 0) + ALPHA_LAPLACE;
  const den = LANG.total + ALPHA_LAPLACE * VOCAB_SIZE;
  return num / den;
}

/** Ký tự cuối của văn bản đã dịch (viết hoa); rỗng / dấu cách / lỗi → ' '. */
function prevChar() {
  if (!text) return ' ';
  const last = Array.from(text).slice(-1)[0];
  if (!last || last === ' ' || last === '\uFFFD') return ' ';
  return last.toUpperCase();
}

/** Chi phí −log10 P(c); chữ số và dấu câu dùng xác suất cố định. */
function charCost(c, prev = prevChar()) {
  if (/[0-9]/.test(c)) return -Math.log10(P_DIGIT);
  if (!/[A-Z]/.test(c)) return -Math.log10(P_PUNCT);
  return -Math.log10(letterProbability(c, prev));
}

/** Chữ cái có xác suất cao nhất sau `prev` (dùng bigram đã dựng ở trên). */
function predictNext(prev = prevChar()) {
  let best = '';
  let bestP = -1;
  for (let i = 0; i < 26; i++) {
    const c = String.fromCharCode(65 + i);
    const p = letterProbability(c, prev);
    if (p > bestP) { bestP = p; best = c; }
  }
  return best;
}

/* --- Bảng mã Morse (sinh trực tiếp từ MORSE, không chép tay) -------------- */
const MORSE_GROUPS = [
  { title: 'CHỮ CÁI', chars: [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'] },
  { title: 'CHỮ SỐ', chars: [...'0123456789'] }
];
const MORSE_BY_CHAR = Object.fromEntries(
  Object.entries(MORSE).map(([morse, char]) => [char, morse])
);
let lastChartCode = null;

function buildMorseChart() {
  if (!morseChartEl) return;
  morseChartEl.innerHTML = '';

  for (const group of MORSE_GROUPS) {
    const section = document.createElement('section');
    section.className = 'morse-group';
    const heading = document.createElement('h3');
    heading.textContent = group.title;
    const grid = document.createElement('div');
    grid.className = 'morse-cells';

    for (const char of group.chars) {
      const morseCode = MORSE_BY_CHAR[char];
      if (!morseCode) continue;
      const cell = document.createElement('div');
      cell.className = 'morse-cell';
      cell.dataset.code = morseCode;
      cell.setAttribute('aria-label', `${char}: ${morseCode}`);

      const charEl = document.createElement('b');
      charEl.textContent = char;
      const codeEl = document.createElement('span');
      codeEl.className = 'morse-code';
      for (const symbol of morseCode) {
        const mark = document.createElement('i');
        mark.className = symbol === '.' ? 'morse-dot' : 'morse-dash';
        codeEl.appendChild(mark);
      }
      cell.append(charEl, codeEl);
      grid.appendChild(cell);
    }

    section.append(heading, grid);
    morseChartEl.appendChild(section);
  }

  renderMorseChart(true);
}

/** Tô sáng ô có mã bắt đầu bằng code đang gõ; khớp hoàn toàn thì nền lime. */
function renderMorseChart(force = false) {
  if (!morseChartEl) return;
  if (!force && code === lastChartCode) return;
  lastChartCode = code;
  for (const cell of morseChartEl.querySelectorAll('.morse-cell')) {
    const cellCode = cell.dataset.code;
    cell.classList.toggle('is-prefix', Boolean(code) && cellCode.startsWith(code));
    cell.classList.toggle('is-exact', Boolean(code) && cellCode === code);
  }
}

/** λ dùng cho xếp hạng: nhánh bigram có hằng riêng để dễ chỉnh. */
function rankLambda(prev) {
  const isLetter = prev >= 'A' && prev <= 'Z';
  return (prev === ' ' || isLetter) ? LAMBDA_BIGRAM : LAMBDA_FREQ;
}

/**
 * A* tìm các ký tự Morse gần nhất với chuỗi tín hiệu người dùng.
 * Cây chỉ có 66 node nên duyệt tới khi hàng đợi ưu tiên cạn, rồi xếp hạng
 * toàn bộ node đích theo distance kết hợp tần suất chữ (mục 3.4).
 */
function aStarMorseSearch(code, limit = 3) {
  if (!code) return [];

  const open = [{ node: '', g: 0, h: levenshtein('', code), f: levenshtein('', code) }];
  const found = new Map();
  const MAX_EXPANSIONS = 600;
  let expansions = 0;

  while (open.length && expansions < MAX_EXPANSIONS) {
    expansions++;

    let bestIdx = 0;
    for (let i = 1; i < open.length; i++) {
      if (open[i].f < open[bestIdx].f ||
         (open[i].f === open[bestIdx].f && open[i].h < open[bestIdx].h)) {
        bestIdx = i;
      }
    }
    const current = open.splice(bestIdx, 1)[0];

    const char = MORSE[current.node];
    if (char) {
      const existing = found.get(char);
      if (!existing || current.h < existing.h) {
        found.set(char, {
          char,
          code: current.node,
          distance: current.h,
          g: current.g,
          h: current.h,
          f: current.f
        });
      }
    }

    if (current.node.length >= MAX_DEPTH) continue;
    for (const signal of ['.', '-']) {
      const childNode = current.node + signal;
      const g = current.g + 1;
      const h = levenshtein(childNode, code);
      open.push({ node: childNode, g, h, f: g + h });
    }
  }

  const prev = prevChar();
  const lambda = rankLambda(prev);

  return [...found.values()]
    .map((item) => {
      const cost = charCost(item.char, prev);
      // Mã khớp chính xác luôn hạng 1; còn lại: distance + λ·cost.
      const score = item.distance === 0 ? -1 : item.distance + lambda * cost;
      return { ...item, cost, score };
    })
    .sort((a, b) =>
      a.score - b.score ||
      a.f - b.f ||
      commonPrefixLength(b.code, code) - commonPrefixLength(a.code, code) ||
      Math.abs(a.code.length - code.length) - Math.abs(b.code.length - code.length) ||
      a.code.localeCompare(b.code)
    )
    .slice(0, limit);
}

/* ============================================================================
   PHẦN 3 · MÁY TRẠNG THÁI CHẠM & BỘ ĐỆM MORSE
   ----------------------------------------------------------------------------
   Mỗi ngón là một "nút bấm" vật lý. Ta cần phân biệt 3 loại thao tác:
     • TAP  (chạm)  — chạm rồi nhả trong thời gian giữ cho phép
                        • áp út → chốt từ
                        • út    → xoá lùi 1 bước
     • HOLD (giữ)   — chạm và giữ vượt ngưỡng thời gian
                        • áp út giữ ≥ HOLD_RING_MS  → dấu cách (chốt từ + space)
                        • út    giữ ≥ HOLD_PINKY_MS → clear toàn bộ
   Nhờ vậy "chạm" và "giữ" dùng CÙNG một ngón, chỉ khác độ dài thao tác — không
   cần gõ hai lần liên tiếp như cơ chế double-tap cũ (khó canh thời gian).
   Chống nhiễu bằng cách chỉ xác nhận trạng thái khi nó ổn định STABLE_FRAMES
   khung hình liên tiếp; muốn có lệnh mới thì phải NHẢ ngón (về neutral) trước.
   ========================================================================== */

let pinchGate = Number(localStorage.getItem(GATE_KEY)) || 0.34;
let soundOn = localStorage.getItem(SOUND_KEY) !== 'off';

/* --- Chế độ đặc trưng (lưu lựa chọn vào localStorage) -------------------- */
const savedMode = localStorage.getItem(MODE_KEY);
let featureMode = FEATURE_MODES.includes(savedMode) ? savedMode : 'rel12';
let useDepth = localStorage.getItem(DEPTH_KEY) !== 'off';
let rotateTest = null;   // phiên "Test xoay 5s" đang chạy (null = không chạy)

const touch = {
  active: null,        // ngón đang được xác nhận là chạm ngón cái
  candidate: 'neutral',// trạng thái thô của khung hình này
  frames: 0,           // số khung hình liên tiếp giữ trạng thái candidate
  startedAt: 0,        // thời điểm bắt đầu chạm
  holdFired: false,    // ngón đang chạm đã kích hoạt lệnh "giữ" chưa
  lastSignalAt: -Infinity  // thời điểm thêm tín hiệu gần nhất (âm vô cực = chưa có)
};

/* --- Âm thanh phản hồi (Web Audio API) ----------------------------------- */
let audioCtx = null;

function beep(freq, dur = 0.07, volume = 0.1) {
  if (!soundOn) return;
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
    const t0 = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, t0);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(volume, t0 + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  } catch (e) {
    /* trình duyệt chưa cho phép audio → bỏ qua */
  }
}

/* --- Hiển thị ------------------------------------------------------------- */

/** Vẽ lại toàn bộ phần văn bản: bản dịch, mã đang nhập, gợi ý A*. */
function render() {
  morseEl.textContent = code || 'Chưa có ký tự';
  textEl.textContent = text || '—';
  renderSuggestions();
  renderModeBadges();
  renderScan();
  renderMorseChart();
}

/** Hiển thị Top 3 gợi ý từ A* dưới dòng morseInput. */
function renderSuggestions() {
  suggestionsEl.innerHTML = '';

  if (!code) {
    const empty = document.createElement('span');
    empty.className = 'suggest-empty';
    empty.textContent = 'Nhập tín hiệu để gợi ý';
    suggestionsEl.appendChild(empty);
    return;
  }

  const results = aStarMorseSearch(code, 3);
  if (!results.length) {
    const empty = document.createElement('span');
    empty.className = 'suggest-empty';
    empty.textContent = 'Không có gợi ý';
    suggestionsEl.appendChild(empty);
    return;
  }

  results.forEach((item, index) => {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'suggest-chip' + (index === 0 ? ' is-best' : '');
    chip.title = `Mã ${item.code} · độ lệch ${item.distance}`;
    chip.innerHTML =
      `<b>${item.char}</b>` +
      `<span class="chip-code">${item.code}</span>` +
      `<span class="chip-cost">lệch ${item.distance}</span>`;
    chip.addEventListener('click', () => {
      pushLetter(item.char);
      hint.textContent = `Đã thêm ${item.char} (${item.code})`;
      code = '';
      render();
    });
    suggestionsEl.appendChild(chip);
  });
}

/** Cập nhật nhãn cách nhận diện ở tiêu đề camera & khu vực luyện mẫu. */
function renderModeBadges() {
  const samples = loadSamples();
  const mode = currentMode(samples);
  const label = mode === 'knn' ? 'Nhận diện đã hiệu chỉnh' : 'Nhận diện cơ bản';
  modeBadge.textContent = label;
  modeBadge.classList.toggle('is-knn', mode === 'knn');
  trainerModeEl.textContent = label;
  trainerModeEl.classList.toggle('is-knn', mode === 'knn');

  const counts = sampleCounts(samples);
  document.querySelectorAll('.sample-button').forEach((btn) => {
    const b = btn.querySelector('b');
    if (b) b.textContent = `${counts[btn.dataset.label] ?? 0}/${MIN_PER_LABEL}`;
  });
}

/** Nối ký tự vào văn bản đã dịch. */
function pushLetter(char) {
  text += char;
}

/** Bắn thông báo ngắn trên khung hình camera ("● chấm", "↵ A"...). */
let flashTimer = null;
function flashAction(msg, kind) {
  actionFlash.textContent = msg;
  actionFlash.className = 'action-flash show' + (kind ? ` is-${kind}` : '');
  clearTimeout(flashTimer);
  flashTimer = setTimeout(() => {
    actionFlash.className = 'action-flash';
  }, 900);
}

/**
 * Ngưỡng "giữ" (ms) của từng ngón; 0 = ngón kích hoạt ngay khi chạm.
 * Áp út / út được phân biệt chạm-vs-giữ theo chính ngưỡng này.
 */
function holdThreshold(finger) {
  if (finger === 'ring') return HOLD_RING_MS;
  if (finger === 'pinky') return HOLD_PINKY_MS;
  return 0;
}

/** Cập nhật bảng lệnh 4 ngón theo trạng thái chạm hiện tại. */
function updateHud() {
  for (const item of fingerItems) {
    const on = item.dataset.finger === touch.active;
    if (item.classList.contains('is-active') !== on) item.classList.toggle('is-active', on);
  }

  const holdMs = holdThreshold(touch.active);
  const holding = holdMs > 0 && !touch.holdFired;
  for (const item of fingerItems) {
    const on = holding && item.dataset.finger === touch.active;
    if (item.classList.contains('is-holding') !== on) item.classList.toggle('is-holding', on);
  }

  if (holding) {
    const p = Math.min(1, (performance.now() - touch.startedAt) / holdMs);
    holdFill.style.width = `${(p * 100).toFixed(1)}%`;
    holdFill.parentElement.classList.add('is-visible');
  } else {
    holdFill.style.width = '0%';
    holdFill.parentElement.classList.remove('is-visible');
  }
}

/* --- Lệnh ---------------------------------------------------------------- */

/** Thêm một tín hiệu '.' hoặc '-' vào bộ đệm. */
function addSignal(signal) {
  code += signal;
  hint.textContent = signal === '.' ? 'Đã thêm chấm' : 'Đã thêm gạch';
  flashAction(signal === '.' ? '● chấm' : '━ gạch', signal === '.' ? 'dot' : 'dash');
  beep(signal === '.' ? 940 : 640, signal === '.' ? 0.06 : 0.11);
  render();
}

/**
 * Chốt ký tự hiện tại. Nếu `code` không khớp chính xác từ điển (dư/thiếu
 * tín hiệu), dùng Top 1 của A* để tự sửa lỗi.
 */
function commitLetter() {
  if (!code) {
    hint.textContent = 'Chưa có tín hiệu để chốt';
    flashAction('↵ chưa có tín hiệu', 'ring');
    return;
  }

  let char = MORSE[code];

  if (char) {
    hint.textContent = `→ ${char}`;
    flashAction(`↵ ${char}`, 'ring');
  } else {
    const best = aStarMorseSearch(code, 1)[0];
    if (best) {
      char = best.char;
      hint.textContent = `Đã sửa: ${code} → ${best.code} = ${char}`;
      flashAction(`↵ sửa thành ${char}`, 'ring');
    } else {
      char = '\uFFFD';
      hint.textContent = 'Mã chưa hợp lệ';
      flashAction('↵ mã chưa hợp lệ', 'ring');
    }
  }

  pushLetter(char);
  code = '';
  render();
}

/** Chốt từ + dấu cách (ngón áp út chạm 2 lần). */
function addSpace() {
  commitLetter();
  text += ' ';
  hint.textContent = 'Đã thêm dấu cách';
  flashAction('␣ dấu cách', 'ring');
  beep(1080, 0.05, 0.08);
  render();
}

/** Xoá: lùi 1 tín hiệu trong bộ đệm; nếu bộ đệm rỗng thì lùi 1 ký tự văn bản. */
function deleteLast() {
  if (code) {
    code = code.slice(0, -1);
    hint.textContent = 'Đã xóa tín hiệu';
    flashAction('⌫ xoá tín hiệu', 'pinky');
  } else if (text) {
    text = Array.from(text).slice(0, -1).join('');
    hint.textContent = 'Đã xóa 1 ký tự';
    flashAction('⌫ xoá ký tự', 'pinky');
  } else {
    hint.textContent = 'Không còn gì để xoá';
    flashAction('⌫ trống', 'pinky');
  }
  beep(430, 0.05, 0.08);
  render();
}

/** Xoá tất cả (ngón út giữ đủ lâu, hoặc nút "Xóa tất cả"). */
function clearAll() {
  code = '';
  text = '';
  hint.textContent = 'Đã xóa tất cả';
  flashAction('🗑 xoá tất cả — bắt đầu lại', 'clear');
  beep(320, 0.16, 0.12);
  render();
}

/* ============================================================================
   PHẦN 3B · BÀN PHÍM QUÉT (chạy song song Morse)
   ----------------------------------------------------------------------------
   Cùng 4 ngón, cùng máy trạng thái chạm, nhưng lệnh được định tuyến qua
   handleFingerEvent(finger, kind). Chế độ quét có 3 cấp:
     1. chọn nhóm (Trỏ/Giữa/Áp út/Út = 4 nhóm)
     2. chọn ô trong nhóm (Trỏ=ô 1 … Út=ô 4)
     3. nếu ô có 2 chữ: Trỏ = chữ đầu, Giữa = chữ sau
   Giữ Áp út = dấu cách; giữ Út = lùi 1 cấp (ở cấp 1 thì xoá 1 ký tự).
   ========================================================================== */

/** Định tuyến sự kiện ngón: Morse giữ y hành vi cũ, chế độ quét có bảng riêng. */
function handleFingerEvent(finger, kind) {
  return inputMode === 'scan' ? scanHandle(finger, kind) : morseHandle(finger, kind);
}

function morseHandle(finger, kind) {
  if (kind === 'touch') {
    if (finger === 'index') addSignal('.');
    else if (finger === 'middle') addSignal('-');
    return;
  }
  if (finger === 'ring') {
    if (kind === 'hold') addSpace();
    else commitLetter();
    return;
  }
  if (finger === 'pinky') {
    if (kind === 'hold') clearAll();
    else deleteLast();
  }
}

function scanHandle(finger, kind) {
  if (kind === 'hold') {
    const result = scanNextState(scan, finger, 'hold');
    if (result.action === 'none') return;
    scan.lastAt = performance.now();
    applyScanResult(result);
    return;
  }
  scanSelect(finger);
}

/**
 * Hàm thuần tuý: tính trạng thái kế tiếp của bàn phím quét.
 * Không đụng DOM/văn bản để __selfCheck có thể kiểm tra trực tiếp.
 * @returns {{level:number, group:string|null, leaf:number|null, action:string, char?:string}}
 */
function scanNextState(state, finger, kind = 'touch') {
  const base = { level: state.level, group: state.group, leaf: state.leaf };
  if (kind === 'hold') {
    if (finger === 'pinky') {
      if (state.level > 1) {
        const level = state.level - 1;
        return { ...base, level, group: level === 1 ? null : state.group, leaf: null, action: 'back' };
      }
      return { level: 1, group: null, leaf: null, action: 'delete' };
    }
    if (finger === 'ring') {
      return { level: 1, group: null, leaf: null, action: 'space' };
    }
    return { ...base, action: 'none' };
  }

  if (state.level === 1) {
    if (!SCAN_LAYOUT[finger]) return { ...base, action: 'none' };
    return { level: 2, group: finger, leaf: null, action: 'group' };
  }

  if (state.level === 2) {
    const index = SCAN_ORDER.indexOf(finger);
    const leaf = SCAN_LAYOUT[state.group]?.[index];
    if (!leaf || !leaf.length) return { ...base, action: 'none' };
    if (leaf.length === 1) {
      return { level: 1, group: null, leaf: null, action: 'char', char: leaf[0] };
    }
    return { level: 3, group: state.group, leaf: index, action: 'leaf' };
  }

  if (state.level === 3) {
    if (finger !== 'index' && finger !== 'middle') return { ...base, action: 'none' };
    const leaf = SCAN_LAYOUT[state.group]?.[state.leaf];
    const char = leaf && leaf[finger === 'index' ? 0 : 1];
    if (!char) return { ...base, action: 'none' };
    return { level: 1, group: null, leaf: null, action: 'char', char };
  }

  return { ...base, action: 'none' };
}

function resetScan() {
  scan.level = 1;
  scan.group = null;
  scan.leaf = null;
  scan.lastAt = performance.now();
  scan.note = '';
}

/** Áp kết quả scanNextState vào trạng thái + giao diện/văn bản. */
function applyScanResult(result) {
  scan.level = result.level;
  scan.group = result.group;
  scan.leaf = result.leaf;

  if (result.action === 'char') {
    pushLetter(result.char);
    scan.level = 1;
    scan.group = null;
    scan.leaf = null;
    scan.note = `Đã chọn "${result.char}" — chọn nhóm tiếp theo.`;
    hint.textContent = `Quét → ${result.char}`;
    flashAction(`↵ ${result.char}`, 'ring');
    beep(880, 0.06, 0.08);
    render();
    return;
  }

  if (result.action === 'space') {
    text += ' ';
    scan.note = 'Đã thêm dấu cách — về cấp 1.';
    hint.textContent = 'Quét: dấu cách';
    flashAction('␣ dấu cách', 'ring');
    beep(1080, 0.05, 0.08);
    render();
    return;
  }

  if (result.action === 'delete') {
    deleteLast();
    scan.note = 'Đã xoá 1 ký tự.';
    return;
  }

  if (result.action === 'back') {
    scan.note = 'Đã quay lại 1 cấp.';
    flashAction('↩ quay lại', 'ring');
    beep(430, 0.05, 0.08);
    renderScan();
    return;
  }

  if (result.action === 'group') {
    scan.note = `Nhóm ${LABEL_NAMES[result.group]} — chọn ô.`;
    flashAction(`▸ ${LABEL_NAMES[result.group]}`, 'ring');
    beep(760, 0.05, 0.08);
    renderScan();
    return;
  }

  if (result.action === 'leaf') {
    scan.note = `Ô ${result.leaf + 1} — chọn chữ.`;
    flashAction('▸ chọn chữ', 'ring');
    beep(780, 0.05, 0.08);
    renderScan();
    return;
  }

  renderScan();
}

/** Một lần CHẠM chọn (cấp 1 → nhóm, cấp 2 → ô, cấp 3 → chữ). */
function scanSelect(finger) {
  const result = scanNextState(scan, finger, 'touch');
  if (result.action === 'none') return;

  scan.note = '';
  const cell = scanGridEl?.querySelector(`.scan-cell[data-finger="${finger}"]:not(:disabled)`);
  flashCell(cell);
  scan.lastAt = performance.now();
  applyScanResult(result);
}

/** Nháy sáng ô vừa chọn ngay trước khi bảng đổi cấp (DOM cũ bị dựng lại). */
function flashCell(el) {
  if (!el) return;
  const rect = el.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  const box = document.createElement('span');
  box.className = 'scan-flash-box';
  box.style.left = `${rect.left}px`;
  box.style.top = `${rect.top}px`;
  box.style.width = `${rect.width}px`;
  box.style.height = `${rect.height}px`;
  document.body.appendChild(box);
  setTimeout(() => box.remove(), 480);
}

/** Vẽ bảng quét 4 ô lớn theo cấp hiện tại; gợi ý chữ tiếp theo bằng bigram. */
function renderScan() {
  if (inputMode !== 'scan' || !scanGridEl) return;

  const suggestOn = scanSuggestToggle ? scanSuggestToggle.checked : true;
  const suggested = suggestOn ? predictNext(prevChar()) : '';
  const cells = [];

  if (scan.level === 1) {
    for (const finger of SCAN_ORDER) {
      const chars = SCAN_LAYOUT[finger].flat();
      cells.push({ finger, name: LABEL_NAMES[finger], content: chars.join(' '), chars });
    }
    scanBreadcrumbEl.textContent = 'Bước 1/2 · chọn nhóm';
    scanHintEl.textContent = 'Chạm ngón để chọn nhóm.';
  } else if (scan.level === 2) {
    const leaves = SCAN_LAYOUT[scan.group] || [];
    for (let i = 0; i < 4; i++) {
      const chars = leaves[i] || [];
      cells.push({ finger: SCAN_ORDER[i], name: `Ô ${i + 1}`, content: chars.join(' '), chars });
    }
    const hasPair = leaves.some((leaf) => leaf && leaf.length > 1);
    scanBreadcrumbEl.textContent =
      `${LABEL_NAMES[scan.group]} › Bước 2/${hasPair ? 3 : 2} · chọn ô`;
    scanHintEl.textContent = 'Chạm ngón tương ứng với ô (Trỏ = ô 1 … Út = ô 4).';
  } else {
    const leaf = SCAN_LAYOUT[scan.group]?.[scan.leaf] || [];
    for (let i = 0; i < 4; i++) {
      const char = leaf[i];
      cells.push({
        finger: SCAN_ORDER[i],
        name: i < 2 ? LABEL_NAMES[SCAN_ORDER[i]] : '—',
        content: char || '—',
        chars: char ? [char] : [],
        disabled: !char
      });
    }
    scanBreadcrumbEl.textContent = `${LABEL_NAMES[scan.group]} › ô ${scan.leaf + 1} › chọn chữ`;
    scanHintEl.textContent = 'Trỏ = chữ đầu, Giữa = chữ sau.';
  }

  if (scanHintEl) scanHintEl.textContent = scan.note || scanHintEl.textContent;

  scanGridEl.innerHTML = '';
  for (const cell of cells) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `scan-cell is-${cell.finger}`;
    btn.dataset.finger = cell.finger;
    btn.disabled = Boolean(cell.disabled);
    if (cell.chars.includes(suggested)) btn.classList.add('is-suggested');
    btn.innerHTML =
      `<span class="scan-cell-name">${cell.name}</span>` +
      `<span class="scan-cell-content">${cell.content}</span>`;
    btn.addEventListener('click', () => pressFinger(cell.finger));
    scanGridEl.appendChild(btn);
  }
}

/** Bấm chuột/phím số mô phỏng một lần chạm ngón (áp út/út tính ở lúc nhả). */
function pressFinger(finger) {
  if (finger === 'ring' || finger === 'pinky') handleFingerEvent(finger, 'tap');
  else handleFingerEvent(finger, 'touch');
}

/** Cập nhật nhãn bảng lệnh 4 ngón theo chế độ nhập. */
function updateFingerHud() {
  const scanMode = inputMode === 'scan';
  const morseActions = {
    index: 'dấu chấm',
    middle: 'dấu gạch',
    ring: 'chạm: chốt từ<br>giữ: dấu cách',
    pinky: 'chạm: xoá<br>giữ: xoá tất cả'
  };
  const scanActions = {
    index: 'chạm: chọn nhóm / ô / chữ',
    middle: 'chạm: chọn nhóm / ô / chữ',
    ring: 'chạm: chọn<br>giữ: dấu cách',
    pinky: 'chạm: chọn<br>giữ: quay lại / xoá'
  };
  for (const item of fingerItems) {
    const key = item.dataset.finger;
    const glyphEl = item.querySelector('.finger-glyph');
    const actionEl = item.querySelector('.finger-action');
    if (glyphEl) {
      glyphEl.textContent = scanMode ? String(SCAN_ORDER.indexOf(key) + 1) : FINGER_BY_KEY[key].glyph;
    }
    if (actionEl) actionEl.innerHTML = (scanMode ? scanActions : morseActions)[key] || '';
  }
}

/** Áp chế độ nhập vào giao diện: công tắc, bảng quét, các cụm chỉ dành cho Morse. */
function renderInputMode() {
  const scanMode = inputMode === 'scan';
  document.body.classList.toggle('mode-scan', scanMode);
  for (const btn of inputModeButtons) {
    const active = btn.dataset.mode === inputMode;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', String(active));
  }
  if (scanPanelEl) scanPanelEl.hidden = !scanMode;
  if (morseRowEl) morseRowEl.hidden = scanMode;
  if (suggestRowEl) suggestRowEl.hidden = scanMode;
  if (fallbackActionsEl) fallbackActionsEl.hidden = scanMode;
  if (morseChartDetailsEl) morseChartDetailsEl.open = !scanMode;
  updateFingerHud();
  if (scanMode) renderScan();
}

/** Đổi chế độ: huỷ chạm, xoá bộ đệm Morse, reset bàn phím quét — giữ nguyên văn bản. */
function setInputMode(mode) {
  const next = mode === 'scan' ? 'scan' : 'morse';
  if (next === inputMode) return;
  inputMode = next;
  localStorage.setItem(INPUT_MODE_KEY, inputMode);
  cancelTouch();
  code = '';
  resetScan();
  hint.textContent = 'Sẵn sàng';
  scan.note = 'Chạm ngón để chọn nhóm.';
  renderInputMode();
  render();
}

/** Quá SCAN_IDLE_MS không chọn gì ⇒ tự về cấp 1 (kể cả khi đã rút tay khỏi khung). */
function checkScanIdle() {
  if (inputMode !== 'scan' || scan.level === 1) return;
  if (performance.now() - scan.lastAt < SCAN_IDLE_MS) return;
  resetScan();
  scan.note = 'Đã tự về cấp 1 (để lâu không chọn).';
  flashAction('↩ về cấp 1', 'ring');
  renderScan();
}
setInterval(checkScanIdle, 500);

/* --- Chế độ demo ?demo=1 / nút "Thử bằng chuột" --------------------------- */

function enableDemo() {
  demoMode = true;
  document.body.classList.add('is-demo');
  if (demoOverlayEl) demoOverlayEl.hidden = false;
  statusEl.textContent = 'Chế độ thử bằng chuột';
  badge.textContent = 'Không cần camera — dùng phím 1–4';
}

/* --- Máy trạng thái chạm -------------------------------------------------- */

function beginTouch(finger, now) {
  touch.active = finger;
  touch.startedAt = now;
  touch.holdFired = false;

  if (finger === 'index' || finger === 'middle') {
    if (now - touch.lastSignalAt < SIGNAL_GAP_MS) return;
    touch.lastSignalAt = now;
    handleFingerEvent(finger, 'touch');
    return;
  }

  // ring / pinky: chờ nhả (tap) hoặc giữ đủ lâu (hold) mới biết là lệnh nào
  if (inputMode === 'scan') {
    if (finger === 'ring') flashAction('↵ giữ để thêm dấu cách…', 'ring');
    else flashAction('↩ giữ để quay lại / xoá…', 'pinky');
  } else if (finger === 'ring') {
    flashAction('↵ giữ để thêm dấu cách…', 'ring');
  } else {
    flashAction('⌫ giữ để xoá tất cả…', 'pinky');
  }
}

function endTouch(now) {
  const finger = touch.active;
  if (!finger) return;

  // Nhả trước khi đủ ngưỡng giữ ⇒ đây là một lần CHẠM
  if ((finger === 'ring' || finger === 'pinky') && !touch.holdFired) {
    handleFingerEvent(finger, 'tap');
  }

  touch.active = null;
  touch.holdFired = false;
}

/**
 * Huỷ trạng thái chạm mà KHÔNG phát lệnh — dùng khi bàn tay biến mất khỏi
 * khung hình hoặc tab bị ẩn, để một cú mất dấu tay không bị hiểu thành "xoá".
 */
function cancelTouch() {
  touch.active = null;
  touch.candidate = 'neutral';
  touch.frames = 0;
  touch.holdFired = false;
  updateHud();
}

/**
 * Nạp 1 khung hình landmark vào máy trạng thái.
 * @returns {object|null} kết quả nhận diện của khung hình
 */
function updateTouch(landmarks, now) {
  const det = detectTouchTarget(landmarks);
  lastDetection = det;

  // --- Chống nhiễu: chỉ đổi trạng thái khi ổn định STABLE_FRAMES khung ------
  if (det.label === touch.candidate) touch.frames++;
  else { touch.candidate = det.label; touch.frames = 1; }

  let stable = touch.active;
  if (touch.frames >= STABLE_FRAMES) stable = touch.candidate;

  if (stable !== touch.active) {
    if (touch.active) endTouch(now);
    if (stable !== 'neutral') beginTouch(stable, now);
  }

  // --- Giữ đủ lâu → lệnh "giữ" (Morse: áp út=dấu cách, út=clear; quét: út=lùi cấp)
  const holdMs = holdThreshold(touch.active);
  if (holdMs > 0 && !touch.holdFired && now - touch.startedAt >= holdMs) {
    touch.holdFired = true;
    handleFingerEvent(touch.active, 'hold');
  }

  // --- Nhãn trạng thái trên camera ---------------------------------------
  const names = inputMode === 'scan'
    ? {
        index: 'Trỏ · chọn nhóm / ô / chữ',
        middle: 'Giữa · chọn nhóm / ô / chữ',
        ring: touch.holdFired ? 'Áp út giữ · dấu cách' : 'Áp út · chọn (chạm)',
        pinky: touch.holdFired ? 'Út giữ · quay lại / xoá' : 'Út · chọn (chạm)',
        neutral: 'Sẵn sàng · chạm ngón để chọn'
      }
    : {
        index: 'Trỏ chạm cái · dấu chấm',
        middle: 'Giữa chạm cái · dấu gạch',
        ring: touch.holdFired ? 'Áp út giữ · dấu cách' : 'Áp út chạm cái · chốt từ',
        pinky: touch.holdFired ? 'Út giữ · đã xoá tất cả' : 'Út chạm cái · xoá',
        neutral: 'Sẵn sàng · chạm ngón cái'
      };
  let label = names[det.label] || 'Sẵn sàng';
  label += det.source === 'knn'
    ? ` · đã hiệu chỉnh ${(det.confidence * 100).toFixed(0)}%`
    : ' · nhận diện cơ bản';
  if (badge.textContent !== label) badge.textContent = label;

  // --- Dòng debug: chế độ đặc trưng, tay, nhãn, confidence, khoảng cách gần nhất
  if (debugLineEl) {
    const src = det.source === 'knn' ? `đã hiệu chỉnh ${(det.confidence * 100).toFixed(0)}%` : 'nhận diện cơ bản';
    const near = det.nearest != null ? ` · d=${det.nearest.toFixed(3)}` : '';
    const debug = `${featureMode}${useDepth ? '+z' : ''} · tay ${currentHand || '?'} · ${det.label} · ${src}${near}`;
    if (debugLineEl.textContent !== debug) debugLineEl.textContent = debug;
  }

  return det;
}

/* ============================================================================
   PHẦN 4 · MEDIAPIPE HANDS + CAMERA
   ========================================================================== */

let lastCanvasW = 0;
let lastCanvasH = 0;

function drawSkeletonPrettier(ctx, lm, w, h, touchActive, activeKey) {
  // Tính xem có 2 ngón nào đang chạm nhau không (giữa các đầu ngón)
  const tips = [4, 8, 12, 16, 20];
  let anyTouch = false;
  for (let i = 0; i < tips.length; i++) {
    for (let j = i + 1; j < tips.length; j++) {
      const a = lm[tips[i]], b = lm[tips[j]];
      if (!a || !b) continue;
      const dx = a.x - b.x, dy = a.y - b.y;
      if (Math.hypot(dx, dy) < 0.11) { anyTouch = true; }
    }
  }
  const conn = [
    [0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[5,9],[9,10],[10,11],[11,12],
    [9,13],[13,14],[14,15],[15,16],[13,17],[17,18],[18,19],[19,20],[0,17]
  ];
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const [a,b] of conn) {
    const p1 = lm[a], p2 = lm[b];
    if (!p1 || !p2) continue;
    const x1 = p1.x * w, y1 = p1.y * h, x2 = p2.x * w, y2 = p2.y * h;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.strokeStyle = 'rgba(201,242,107,0.55)';
    ctx.lineWidth = 5;
    ctx.shadowColor = '#c9f26b';
    ctx.shadowBlur = 10;
    ctx.stroke();
  }
  // điểm khớp
  for (let i = 0; i < lm.length; i++) {
    const p = lm[i];
    if (!p) continue;
    const cx = p.x * w, cy = p.y * h;
    const isTip = tips.includes(i);
    const isActive = touchActive && (isTip ? (FINGER_BY_KEY[touchActive] && FINGER_BY_KEY[touchActive].tip === i) : false);
    const glow = (anyTouch && isTip) || isActive;
    if (glow) {
      const r = isActive ? 22 : 18;
      const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
      grad.addColorStop(0, '#ffffff');
      grad.addColorStop(0.35, '#c9f26b');
      grad.addColorStop(0.7, '#ff7446');
      grad.addColorStop(1, 'rgba(255,116,70,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowColor = '#c9f26b';
      ctx.shadowBlur = 25;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.55, 0, Math.PI * 2);
      ctx.stroke();
      ctx.shadowBlur = 0;
    } else {
      const r = isTip ? 9 : 5;
      ctx.fillStyle = isTip ? '#ff7446' : '#c9f26b';
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(cx, cy, r + 1.5, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  // Đường nối ngón cái với ngón đang chạm (nếu có)
  if (touchActive && FINGER_BY_KEY[touchActive]) {
    const thumb = lm[4];
    const tip = lm[FINGER_BY_KEY[touchActive].tip];
    if (thumb && tip) {
      const x1 = thumb.x * w, y1 = thumb.y * h, x2 = tip.x * w, y2 = tip.y * h;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 4;
      ctx.shadowColor = '#ff7446';
      ctx.shadowBlur = 15;
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.beginPath();
      ctx.arc(x1, y1, 10, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(201,242,107,0.7)';
      ctx.fill();
    }
  }
  ctx.restore();
}

/**
 * Callback mỗi khung hình từ MediaPipe.
 * Tối ưu: chỉ cập nhật canvas.width/height khi kích thước video THAY ĐỔI,
 * vì gán lại width/height sẽ reset toàn bộ context và gây tốn CPU/GPU.
 */
function onResults(results) {
  const w = video.videoWidth || CANVAS_W;
  const h = video.videoHeight || CANVAS_H;

  if (w !== lastCanvasW || h !== lastCanvasH) {
    canvas.width = w;
    canvas.height = h;
    lastCanvasW = w;
    lastCanvasH = h;
  }

  ctx.save();
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(results.image, 0, 0, canvas.width, canvas.height);

  const hands = results.multiHandLandmarks;

  if (hands && hands.length) {
    const lm = hands[0];
    currentLandmarks = lm;
    currentHand = results.multiHandedness?.[0]?.label || null;

    drawSkeletonPrettier(ctx, lm, canvas.width, canvas.height, touch.active, touch.active ? touch.active : null);

    const det = updateTouch(lm, performance.now());
    updateHud();
    sampleRotateTest(det);
  } else {
    currentLandmarks = null;
    currentHand = null;
    lastDetection = null;
    if (touch.active) cancelTouch();
    badge.textContent = 'Đưa một bàn tay vào khung';
  }

  ctx.restore();
}

/* ============================================================================
   PHẦN 4B · SELF-CHECK (chạy tay 1 lần trong console: __selfCheck())
   ========================================================================== */

/**
 * Tự kiểm tra nhanh đặc trưng & A* trên một bàn tay tổng hợp.
 * In console.table PASS/FAIL và trả về { pass, rows }.
 */
function __selfCheck() {
  const rows = [];
  const add = (check, pass, detail) => rows.push({ check, status: pass ? 'PASS' : 'FAIL', detail });

  // Bàn tay tổng hợp (21 điểm, z = 0), aspect = 1 để test xoay thuần.
  const BASE = [
    [0.50, 0.90], [0.43, 0.83], [0.39, 0.77], [0.36, 0.72], [0.33, 0.67],
    [0.46, 0.71], [0.46, 0.63], [0.46, 0.57], [0.46, 0.51],
    [0.50, 0.70], [0.50, 0.62], [0.50, 0.55], [0.50, 0.49],
    [0.54, 0.71], [0.55, 0.63], [0.56, 0.56], [0.56, 0.50],
    [0.58, 0.73], [0.60, 0.66], [0.61, 0.60], [0.62, 0.55]
  ];
  const toLm = (pts) => pts.map(([x, y]) => ({ x, y, z: 0 }));
  const rotate = (pts, deg) => {
    const r = (deg * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r);
    return pts.map(([x, y]) => [
      0.5 + (x - 0.5) * c - (y - 0.9) * s,
      0.9 + (x - 0.5) * s + (y - 0.9) * c
    ]);
  };

  // 1) Bất biến xoay 30° trong mặt phẳng
  for (const mode of FEATURE_MODES) {
    const a = extractFeatures(toLm(BASE), 'Left', mode, 1, mode === 'canon63');
    const b = extractFeatures(toLm(rotate(BASE, 30)), 'Left', mode, 1, mode === 'canon63');
    const d = a && b && a.length === b.length ? euclideanDistance(a, b) : Infinity;
    add(`xoay 30° · ${mode}`, d < 1e-3, `d=${d.toExponential(2)} · dim=${a ? a.length : 0}`);
  }

  // 2) A*: ký tự khớp chính xác (distance = 0) luôn hạng 1
  const exact = [['.---', 'J'], ['--.-', 'Q'], ['--..', 'Z'], ['....-', '4'], ['.....', '5'], ['-....', '6']];
  for (const [morseCode, ch] of exact) {
    const r = aStarMorseSearch(morseCode, 3);
    add(`A* "${morseCode}" → ${ch}`, r[0]?.char === ch, r.map((x) => x.char).join(','));
  }
  add("A* '' → []", aStarMorseSearch('', 3).length === 0, 'rỗng');

  const amb = aStarMorseSearch('.-....', 3);
  const validChars = new Set(Object.values(MORSE));
  add(
    'A* ".-...." ≤ 3 & hợp lệ',
    amb.length > 0 && amb.length <= 3 && amb.every((x) => validChars.has(x.char)),
    amb.map((x) => x.char).join(',')
  );

  const punct = aStarMorseSearch('.-.-.-', 3);
  add('A* ".-.-.-" → .', punct[0]?.char === '.', punct.map((x) => x.char).join(','));

  // 3) Điều kiện mẫu: ≥ MIN_PER_LABEL cho MỖI nhãn
  const oneLabel = Array.from({ length: 5 }, () => ({ label: 'index' }));
  add('5 mẫu 1 nhãn → heuristic', currentMode(oneLabel) === 'heuristic', currentMode(oneLabel));

  const allLabels = [];
  for (const l of LABELS) for (let i = 0; i < MIN_PER_LABEL; i++) allLabels.push({ label: l });
  add(`${MIN_PER_LABEL} mẫu/nhãn → knn`, currentMode(allLabels) === 'knn', currentMode(allLabels));

  // 4) Bàn phím quét: các chuỗi chọn theo bố cục 8.2
  const scanRun = (events) => {
    let state = { level: 1, group: null, leaf: null };
    let out = '';
    for (const [finger, kind] of events) {
      const step = scanNextState(state, finger, kind || 'touch');
      state = { level: step.level, group: step.group, leaf: step.leaf };
      if (step.action === 'char') out += step.char;
    }
    return { text: out, state };
  };

  const scanCases = [
    [[['index'], ['ring']], 'E'],
    [[['index'], ['index'], ['index']], 'A'],
    [[['index'], ['index'], ['middle']], 'B'],
    [[['pinky'], ['pinky']], 'Z']
  ];
  for (const [events, expected] of scanCases) {
    const got = scanRun(events);
    const label = events.map(([finger]) => finger).join('+');
    add(`quét ${label} → ${expected}`, got.text === expected, got.text || '(rỗng)');
  }

  const atLevel2 = scanRun([['index']]).state;
  const back = scanNextState(atLevel2, 'pinky', 'hold');
  add(
    'quét: giữ Út ở cấp 2 → cấp 1',
    back.action === 'back' && back.level === 1 && back.group === null,
    `${back.action} · cấp ${back.level}`
  );

  const atLevel1 = scanNextState({ level: 1, group: null, leaf: null }, 'pinky', 'hold');
  add(
    'quét: giữ Út ở cấp 1 → xoá 1 ký tự',
    atLevel1.action === 'delete' && atLevel1.level === 1,
    `${atLevel1.action} · cấp ${atLevel1.level}`
  );

  // 5) Sự kiện Morse qua bộ định tuyến vẫn cho kết quả như cũ
  const saved = { inputMode, code, text, soundOn };
  inputMode = 'morse';
  code = '';
  text = '';
  soundOn = false;
  handleFingerEvent('index', 'touch');
  handleFingerEvent('middle', 'touch');
  const evSignals = code === '.-';
  handleFingerEvent('ring', 'tap');
  const evCommit = text === 'A';
  handleFingerEvent('ring', 'hold');
  const evSpace = text === 'A ';
  handleFingerEvent('pinky', 'tap');
  const evDelete = text === 'A';
  handleFingerEvent('pinky', 'hold');
  const evClear = text === '' && code === '';
  add(
    'Morse: chấm/gạch/chốt/cách/xoá/clear như cũ',
    evSignals && evCommit && evSpace && evDelete && evClear,
    `${evSignals ? '✓' : '✗'}${evCommit ? '✓' : '✗'}${evSpace ? '✓' : '✗'}${evDelete ? '✓' : '✗'}${evClear ? '✓' : '✗'}`
  );
  inputMode = saved.inputMode;
  code = saved.code;
  text = saved.text;
  soundOn = saved.soundOn;
  renderInputMode();
  render();

  console.table(rows);
  const failed = rows.filter((r) => r.status === 'FAIL');
  console.log(failed.length ? `__selfCheck: ${failed.length} FAIL` : '__selfCheck: PASS');
  return { pass: failed.length === 0, rows };
}
window.__selfCheck = __selfCheck;

const handsModel = new Hands({
  locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`
});
handsModel.setOptions({
  maxNumHands: 1,
  // Mô hình nhẹ hơn giảm thời gian suy luận mỗi khung hình, giúp theo kịp camera 60 FPS.
  modelComplexity: 0,
  minDetectionConfidence: 0.7,
  minTrackingConfidence: 0.7
});
handsModel.onResults(onResults);

async function startCamera() {
  try {
    startButton.disabled = true;
    startButton.textContent = 'Đang mở camera…';

    // Mở khoá AudioContext ngay trong thao tác người dùng (yêu cầu của trình duyệt)
    try {
      if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      await audioCtx.resume();
    } catch (e) { /* không có audio cũng không sao */ }

    const stream = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: 'user',
        width: { ideal: CANVAS_W },
        height: { ideal: CANVAS_H },
        // Yêu cầu camera chạy 60 FPS; trình duyệt sẽ chọn mức tốt nhất thiết bị hỗ trợ.
        frameRate: { ideal: 60, max: 60 }
      },
      audio: false
    });

    video.srcObject = stream;
    await video.play();

    const camera = new Camera(video, {
      onFrame: async () => { await handsModel.send({ image: video }); },
      width: CANVAS_W,
      height: CANVAS_H,
      fps: 60
    });
    camera.start();

    document.querySelector('.camera-card').classList.add('active');
    statusEl.textContent = 'Đang nhận diện';
    startButton.textContent = 'Camera đang bật';
  } catch (e) {
    startButton.disabled = false;
    startButton.textContent = 'Thử bật lại camera';
    statusEl.textContent = 'Không thể mở camera';
    badge.textContent = 'Hãy cho phép quyền camera';
  }
}

/* ============================================================================
   PHẦN 5 · GẮN SỰ KIỆN GIAO DIỆN
   ========================================================================== */

startButton.addEventListener('click', startCamera);

document.querySelector('#letterButton').addEventListener('click', commitLetter);
document.querySelector('#spaceButton').addEventListener('click', addSpace);
document.querySelector('#backspaceButton').addEventListener('click', deleteLast);
document.querySelector('#clearAll').addEventListener('click', clearAll);

// --- Bộ huấn luyện k-NN ----------------------------------------------------
document.querySelectorAll('.sample-button').forEach((btn) => {
  btn.addEventListener('click', () => addSample(btn.dataset.label));
});

document.querySelector('#clearSamples').addEventListener('click', () => {
  saveSamples([]);
  renderTrainer();
  trainerStatusEl.textContent =
    `Đã xoá toàn bộ mẫu — quay về cách nhận diện cơ bản (cần ít nhất ${MIN_PER_LABEL} mẫu cho mỗi cử chỉ để dùng cách đã hiệu chỉnh).`;
});

// --- Độ nhạy chạm ----------------------------------------------------------
gateSlider.value = String(pinchGate);
gateValue.textContent = pinchGate.toFixed(2);
gateSlider.addEventListener('input', () => {
  pinchGate = Number(gateSlider.value);
  gateValue.textContent = pinchGate.toFixed(2);
  localStorage.setItem(GATE_KEY, String(pinchGate));
});

// --- Bật/tắt âm thanh ------------------------------------------------------
function renderSound() {
  soundToggle.textContent = soundOn ? '🔊 Âm thanh' : '🔇 Tắt tiếng';
  soundToggle.setAttribute('aria-pressed', String(soundOn));
}
soundToggle.addEventListener('click', () => {
  soundOn = !soundOn;
  localStorage.setItem(SOUND_KEY, soundOn ? 'on' : 'off');
  renderSound();
});

/* --- Test xoay 5s: đo % khung hình khớp ngón mong đợi (mục 3.6) ---------- */

/** Bắt đầu đo 5 giây: giữ tư thế chạm + xoay cổ tay. */
function startRotateTest() {
  const expected = rotateExpectedEl.value;
  if (!currentLandmarks) {
    rotateResultEl.textContent = '⚠️ Chưa thấy tay trong khung — hãy đưa tay vào rồi thử lại.';
    return;
  }
  rotateTest = { expected, until: performance.now() + 5000, frames: 0, hits: 0, confSum: 0 };
  rotateResultEl.textContent =
    `Đang kiểm tra 5 giây cho "${LABEL_NAMES[expected]}" — giữ tư thế chạm và xoay cổ tay…`;
  rotateTestBtn.disabled = true;
}

/** Gọi mỗi khung hình từ onResults; chỉ quan sát, không đổi máy trạng thái chạm. */
function sampleRotateTest(det) {
  if (!rotateTest || !det) return;
  rotateTest.frames++;
  if (det.label === rotateTest.expected) {
    rotateTest.hits++;
    rotateTest.confSum += det.confidence;
  }
  if (performance.now() >= rotateTest.until) {
    const pct = rotateTest.frames ? (rotateTest.hits / rotateTest.frames) * 100 : 0;
    const avg = rotateTest.hits ? rotateTest.confSum / rotateTest.hits : 0;
    rotateResultEl.textContent =
      `Kết quả "${FEATURE_MODE_NAMES[featureMode] || featureMode}": ${pct.toFixed(0)}% khung khớp ` +
      `"${LABEL_NAMES[rotateTest.expected]}" (${rotateTest.hits}/${rotateTest.frames}), ` +
      `độ khớp TB ${(avg * 100).toFixed(0)}%.`;
    rotateTest = null;
    rotateTestBtn.disabled = false;
  }
}

rotateTestBtn.addEventListener('click', startRotateTest);

/** Cập nhật khu vực trainer (nhãn chế độ + thông điệp mặc định). */
function renderTrainer() {
  renderModeBadges();
  const samples = loadSamples();
  if (currentMode(samples) !== 'knn') {
    const missing = missingLabels(samples);
    if (!samples.length && legacyV2Count) {
      trainerStatusEl.textContent =
        `Có ${legacyV2Count} mẫu cũ không dùng được — hãy lưu lại mẫu (ít nhất ${MIN_PER_LABEL} mẫu cho mỗi cử chỉ).`;
    } else {
      trainerStatusEl.textContent = samples.length
        ? `Đã có ${samples.length} mẫu nhưng chưa đủ — còn thiếu: ${missing || '—'}. Cần ít nhất ${MIN_PER_LABEL} mẫu cho mỗi cử chỉ.`
        : `Chưa có mẫu nào. Giữ tư thế chạm ngón cái rồi bấm “Lưu mẫu” — cần ít nhất ${MIN_PER_LABEL} mẫu cho mỗi cử chỉ.`;
    }
  }
}

// --- Chế độ đặc trưng k-NN --------------------------------------------------
featureModeSelect.value = featureMode;
useDepthInput.checked = useDepth;

featureModeSelect.addEventListener('change', () => {
  featureMode = FEATURE_MODES.includes(featureModeSelect.value) ? featureModeSelect.value : 'rel12';
  localStorage.setItem(MODE_KEY, featureMode);
  invalidateVectorCache();
  renderTrainer();
});

useDepthInput.addEventListener('change', () => {
  useDepth = useDepthInput.checked;
  localStorage.setItem(DEPTH_KEY, useDepth ? 'on' : 'off');
  invalidateVectorCache();
  renderTrainer();
});

// --- Mất focus / ẩn tab: huỷ trạng thái chạm đang dở ------------------------
document.addEventListener('visibilitychange', () => {
  if (document.hidden) cancelTouch();
});

/* --- Chuyển chế độ Morse ⇄ Bàn phím quét ---------------------------------- */
for (const btn of inputModeButtons) {
  btn.addEventListener('click', () => setInputMode(btn.dataset.mode));
}

/* --- Gợi ý chữ tiếp theo trong bàn phím quét ------------------------------ */
if (scanSuggestToggle) {
  scanSuggestToggle.checked = localStorage.getItem(SCAN_SUGGEST_KEY) !== 'off';
  scanSuggestToggle.addEventListener('change', () => {
    localStorage.setItem(SCAN_SUGGEST_KEY, scanSuggestToggle.checked ? 'on' : 'off');
    renderScan();
  });
}

/* --- Demo bằng chuột/phím số (?demo=1 hoặc nút "Thử bằng chuột") ---------- */
if (demoButton) demoButton.addEventListener('click', enableDemo);

const DEMO_KEY_FINGERS = {
  Digit1: 'index', Digit2: 'middle', Digit3: 'ring', Digit4: 'pinky',
  Numpad1: 'index', Numpad2: 'middle', Numpad3: 'ring', Numpad4: 'pinky'
};
document.addEventListener('keydown', (event) => {
  if (!demoMode || event.ctrlKey || event.metaKey || event.altKey) return;
  if (event.target?.closest?.('input, select, textarea, dialog')) return;
  const finger = DEMO_KEY_FINGERS[event.code];
  if (!finger) return;
  event.preventDefault();
  if (event.repeat) return;
  if (event.shiftKey && (finger === 'ring' || finger === 'pinky')) {
    handleFingerEvent(finger, 'hold');
    return;
  }
  pressFinger(finger);
});

/* --- Hướng dẫn nhanh ------------------------------------------------------ */
if (guideButton && guideDialog) {
  guideButton.addEventListener('click', () => {
    if (typeof guideDialog.showModal === 'function') guideDialog.showModal();
    else guideDialog.setAttribute('open', '');
  });
  guideClose?.addEventListener('click', () => {
    if (typeof guideDialog.close === 'function') guideDialog.close();
    else guideDialog.removeAttribute('open');
  });
  guideDialog.addEventListener('click', (event) => {
    if (event.target === guideDialog && typeof guideDialog.close === 'function') guideDialog.close();
  });
}

// --- Khởi tạo -------------------------------------------------------------
buildMorseChart();
renderInputMode();
render();
renderTrainer();
renderSound();
if (new URLSearchParams(location.search).get('demo') === '1') enableDemo();
