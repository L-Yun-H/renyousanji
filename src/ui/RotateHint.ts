/**
 * 职责：移动端横屏适配辅助（本工程唯一使用 DOM 的 UI 模块）。
 * - mountRotateHint()：创建/绑定竖屏提示遮罩，监听多种视口信号自动显隐。
 * - attach 的 getGame：在视口/方向变化后强制 Phaser ScaleManager 重新 FIT，
 *   避免部分手机浏览器（尤其 iOS Safari / 内置 WebView）旋转后画布仍停留在旧尺寸。
 * - enterFullscreen()：用户手势内请求全屏（再次调用则退出），进入全屏后尝试锁定横屏方向，
 *   失败静默（iOS Safari 等不支持），不阻断游戏。
 *
 * 真机兼容要点（2026-12-16 真机反馈“已横屏仍卡在请横屏”后加固）：
 * 1) 判定优先看视口尺寸（与 CSS 媒体查询一致）；仅当尺寸相等/异常时才参考
 *    matchMedia('(orientation: portrait)')、visualViewport、screen.orientation；
 * 2) 除 resize / orientationchange 外，还监听 screen.orientation change、visualViewport resize、
 *    matchMedia change、pageshow、fullscreenchange、visibilitychange；
 * 3) 旋转后尺寸更新存在延迟，用多档延时（0/40/120/280/600/1100/1800ms）反复同步与重排画布；
 * 4) 300ms 轮询兜底：某些内置浏览器既不派发 resize 也不派发 orientationchange；
 * 5) CSS `@media (orientation: landscape)` 直接隐藏遮罩（纯 CSS 兜底，不依赖 JS）；
 * 6) 遮罩上的“已横屏？点此进入”按钮：检测仍失败时用户可手动进入（本次会话不再拦截）。
 */

const HINT_ID = 'rotate-hint';
const ENTER_BTN_ID = 'rotate-enter';

/** 只依赖 ScaleManager 的这几个公开方法，避免与 Phaser 类型强耦合 */
type GameLike = {
  scale: {
    getParentBounds: () => boolean;
    refresh: () => unknown;
    updateBounds: () => void;
  };
};

/** 多档延时：覆盖旋转后浏览器布局/地址栏收放更新的不同时机 */
const SYNC_DELAYS_MS = [40, 120, 280, 600, 1100, 1800];
/** 轮询兜底间隔（某些 WebView 不派发 resize/orientationchange） */
const POLL_INTERVAL_MS = 300;

let mounted = false;
let listenersBound = false;
let getGameRef: (() => GameLike | null) | null = null;
let manualDismissed = false;
let lastW = 0;
let lastH = 0;
let lastPortrait: boolean | null = null;
let refitTimers: number[] = [];
let pollTimer: number | null = null;

/** 屏幕朝向锁接口在部分 DOM lib 中缺失 / 非标准，用本地结构收窄 */
interface LockableOrientation {
  lock?: (orientation: string) => Promise<void>;
  unlock?: () => void;
  addEventListener?: (type: string, listener: () => void) => void;
}

/** document 上的旧版全屏属性（Safari 等） */
interface LegacyFullscreenDocument extends Document {
  webkitFullscreenEnabled?: boolean;
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
}

/** HTML 元素上的旧版全屏方法 */
interface LegacyFullscreenElement extends HTMLElement {
  webkitRequestFullscreen?: () => Promise<void> | void;
}

/**
 * 竖屏判定：优先相信视口尺寸（与 CSS `@media (orientation)` 完全一致），
 * 尺寸相等或异常时才参考 matchMedia / visualViewport / screen.orientation。
 * 注意：横屏时遮罩另有纯 CSS 兜底隐藏，因此这里宁可“按视口判竖屏”，
 * 也不能因为 screen.orientation 与视口不同步而把竖屏视口误判成横屏。
 */
export function isPortrait(): boolean {
  const w = window.innerWidth;
  const h = window.innerHeight;

  // 视口尺寸明确：直接作为结论
  if (w > h + 1) return false;
  if (h > w + 1) return true;

  // 视口近似正方形（或 inner 尺寸异常）时，再看其他信号
  const vv = window.visualViewport;
  const orientation = (screen as Screen & { orientation?: { type?: string } }).orientation;
  const type = orientation?.type ?? '';
  let mqPortrait: boolean | null = null;
  try {
    mqPortrait = window.matchMedia('(orientation: portrait)').matches;
  } catch {
    mqPortrait = null;
  }
  if (mqPortrait === false) return false;
  if (vv && vv.width > vv.height + 1) return false;
  if (type.startsWith('landscape')) return false;
  return true;
}

/** 同步遮罩显隐（幂等，可随时调用）；横屏由 CSS 媒体查询兜底隐藏 */
export function syncRotateHint(): void {
  const el = document.getElementById(HINT_ID);
  if (!el) return;
  if (manualDismissed || !isPortrait()) el.classList.add('hidden');
  else el.classList.remove('hidden');
}

/** 强制 Phaser 按当前父容器尺寸重新 FIT（旋转/全屏/地址栏收放后调用） */
function refitGame(): void {
  const game = getGameRef?.();
  if (!game) return;
  try {
    game.scale.getParentBounds();
    game.scale.refresh();
    game.scale.updateBounds();
  } catch {
    /* 游戏尚未就绪或正在销毁：忽略 */
  }
}

/** 立即同步一次，并在多档延时后重复同步（覆盖旋转后布局延迟） */
function scheduleViewportSync(): void {
  syncRotateHint();
  refitGame();
  for (const t of refitTimers) window.clearTimeout(t);
  refitTimers = [];
  for (const delay of SYNC_DELAYS_MS) {
    refitTimers.push(
      window.setTimeout(() => {
        syncRotateHint();
        refitGame();
      }, delay),
    );
  }
}

/** 若 index.html 未提供遮罩节点，则按 styles.css 的结构补建（防御式） */
function ensureHintElement(): HTMLElement {
  const existed = document.getElementById(HINT_ID);
  if (existed) return existed;

  const root = document.createElement('div');
  root.id = HINT_ID;
  // 不预设 hidden：竖屏立即显示，横屏由 CSS 媒体查询隐藏；随后由 applyHint() 接管

  const icon = document.createElement('div');
  icon.className = 'rotate-icon';
  icon.textContent = '⟳';

  const title = document.createElement('div');
  title.className = 'rotate-title';
  title.textContent = '请横屏游玩';

  const sub = document.createElement('div');
  sub.className = 'rotate-sub';
  sub.textContent = '把手机转一下，体验更佳';

  const btn = document.createElement('button');
  btn.id = ENTER_BTN_ID;
  btn.type = 'button';
  btn.className = 'rotate-enter';
  btn.textContent = '已横屏？点此进入';

  root.appendChild(icon);
  root.appendChild(title);
  root.appendChild(sub);
  root.appendChild(btn);
  document.body.appendChild(root);
  return root;
}

/** 给遮罩上的手动进入按钮绑定点击（幂等）；用户在横屏检测失效时仍可进入游戏 */
function bindEnterButton(): void {
  const btn = document.getElementById(ENTER_BTN_ID);
  if (!btn || btn.dataset.bound === '1') return;
  btn.dataset.bound = '1';
  btn.addEventListener('click', (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
    manualDismissed = true;
    lastPortrait = isPortrait();
    lastW = window.innerWidth;
    lastH = window.innerHeight;
    applyHint();
    scheduleViewportSync();
  });
}

/** 应用显隐（含手动进入覆盖） */
function applyHint(): void {
  const el = document.getElementById(HINT_ID);
  if (!el) return;
  if (manualDismissed || !isPortrait()) el.classList.add('hidden');
  else el.classList.remove('hidden');
}

/** 处理一次视口信号变化：记录状态、应用显隐、重排画布 */
function onViewportSignal(): void {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const portrait = isPortrait();
  // 一旦确认横屏，清除“手动进入”覆盖，保证之后再转回竖屏时提示能恢复
  if (!portrait) manualDismissed = false;
  lastW = w;
  lastH = h;
  lastPortrait = portrait;
  applyHint();
  scheduleViewportSync();
}

/** 轮询兜底：不依赖 resize/orientationchange 事件，也能感知尺寸或方向变化 */
function startPolling(): void {
  if (pollTimer !== null) return;
  pollTimer = window.setInterval(() => {
    if (document.hidden) return;
    const w = window.innerWidth;
    const h = window.innerHeight;
    const portrait = isPortrait();
    if (w !== lastW || h !== lastH || portrait !== lastPortrait) {
      onViewportSignal();
    }
  }, POLL_INTERVAL_MS);
}

/**
 * 挂载竖屏提示遮罩并绑定全部视口监听。
 * @param getGame 返回 Phaser.Game 的回调（旋转/全屏后据此重新 FIT 画布）；可缺省
 */
export function mountRotateHint(getGame?: () => GameLike | null): void {
  if (getGame) getGameRef = getGame;
  ensureHintElement();
  bindEnterButton();
  lastW = window.innerWidth;
  lastH = window.innerHeight;
  lastPortrait = isPortrait();
  applyHint();

  if (mounted && listenersBound) return;
  mounted = true;
  if (listenersBound) return;
  listenersBound = true;

  window.addEventListener('resize', onViewportSignal, { passive: true });
  window.addEventListener('orientationchange', onViewportSignal);
  window.addEventListener('pageshow', onViewportSignal);
  window.addEventListener('fullscreenchange', onViewportSignal);
  window.addEventListener('webkitfullscreenchange', onViewportSignal as EventListener);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) onViewportSignal();
  });

  const orientation = (screen as Screen & { orientation?: LockableOrientation }).orientation;
  if (orientation && typeof orientation.addEventListener === 'function') {
    orientation.addEventListener('change', onViewportSignal);
  }

  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', onViewportSignal);
  }

  try {
    const mq = window.matchMedia('(orientation: portrait)');
    if (typeof mq.addEventListener === 'function') mq.addEventListener('change', onViewportSignal);
    else {
      const legacy = mq as MediaQueryList & { addListener?: (cb: () => void) => void };
      legacy.addListener?.(onViewportSignal);
    }
  } catch {
    /* 老浏览器无 matchMedia：由 innerWidth/innerHeight + 轮询兜底 */
  }

  startPolling();

  // 首帧后再校正一次（地址栏/启动动画可能导致初始尺寸滞后）
  requestAnimationFrame(() => {
    applyHint();
    refitGame();
  });
  window.setTimeout(() => {
    applyHint();
    refitGame();
  }, 320);
}

/** 浏览器是否支持全屏 API（不支持时 HUD 隐藏全屏按钮） */
export function isFullscreenSupported(): boolean {
  const doc = document as LegacyFullscreenDocument;
  if (typeof doc.fullscreenEnabled === 'boolean' && doc.fullscreenEnabled) return true;
  if (doc.webkitFullscreenEnabled) return true;
  const el = document.documentElement as LegacyFullscreenElement;
  return typeof el.requestFullscreen === 'function' || typeof el.webkitRequestFullscreen === 'function';
}

/** 是否处于全屏 */
export function isFullscreen(): boolean {
  const doc = document as LegacyFullscreenDocument;
  return Boolean(doc.fullscreenElement || doc.webkitFullscreenElement);
}

/** 尝试锁定横屏方向（失败静默，iOS 不支持） */
async function lockLandscape(): Promise<void> {
  try {
    const orientation = (screen as Screen & { orientation?: LockableOrientation }).orientation;
    if (!orientation || typeof orientation.lock !== 'function') return;
    await orientation.lock('landscape');
  } catch {
    /* 静默失败：不阻断游戏 */
  }
}

/**
 * 请求全屏（已处于全屏则退出）；进入全屏后尝试锁定横屏方向。
 * 必须在用户手势（点击）回调内调用；任何失败都静默，不抛出。
 */
export async function enterFullscreen(): Promise<void> {
  const doc = document as LegacyFullscreenDocument;
  try {
    if (isFullscreen()) {
      if (typeof doc.exitFullscreen === 'function') await doc.exitFullscreen();
      else if (typeof doc.webkitExitFullscreen === 'function') await doc.webkitExitFullscreen();
      scheduleViewportSync();
      return;
    }

    const el = document.documentElement as LegacyFullscreenElement;
    if (typeof el.requestFullscreen === 'function') await el.requestFullscreen();
    else if (typeof el.webkitRequestFullscreen === 'function') await el.webkitRequestFullscreen();
    else return;

    await lockLandscape();
    scheduleViewportSync();
  } catch {
    /* 静默失败：用户可继续以窗口模式游玩 */
  }
}
