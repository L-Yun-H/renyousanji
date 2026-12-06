/**
 * 职责：移动端横屏适配辅助（本工程唯一使用 DOM 的 UI 模块）。
 * - mountRotateHint()：创建/绑定竖屏提示遮罩，监听 resize / orientationchange 自动显隐。
 * - enterFullscreen()：用户手势内请求全屏（再次调用则退出），进入全屏后尝试锁定横屏方向，
 *   失败静默（iOS Safari 等不支持），不阻断游戏。
 * 说明：切后台自动暂停不在此处，由 UIScene 监听 document.visibilitychange 处理。
 */

const HINT_ID = 'rotate-hint';
let mounted = false;
let resizeBound = false;

/** 屏幕朝向锁接口在部分 DOM lib 中缺失 / 非标准，用本地结构收窄 */
interface LockableOrientation {
  lock?: (orientation: string) => Promise<void>;
  unlock?: () => void;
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

/** 竖屏判定：高度 > 宽度 */
export function isPortrait(): boolean {
  return window.innerHeight > window.innerWidth;
}

/** 同步遮罩显隐（幂等，可随时调用） */
export function syncRotateHint(): void {
  const el = document.getElementById(HINT_ID);
  if (!el) return;
  if (isPortrait()) el.classList.remove('hidden');
  else el.classList.add('hidden');
}

/** 若 index.html 未提供遮罩节点，则按 styles.css 的结构补建（防御式） */
function ensureHintElement(): HTMLElement {
  const existed = document.getElementById(HINT_ID);
  if (existed) return existed;

  const root = document.createElement('div');
  root.id = HINT_ID;
  root.className = 'hidden';

  const icon = document.createElement('div');
  icon.className = 'rotate-icon';
  icon.textContent = '⟳';

  const title = document.createElement('div');
  title.className = 'rotate-title';
  title.textContent = '请横屏游玩';

  const sub = document.createElement('div');
  sub.className = 'rotate-sub';
  sub.textContent = '把手机转一下，体验更佳';

  root.appendChild(icon);
  root.appendChild(title);
  root.appendChild(sub);
  document.body.appendChild(root);
  return root;
}

/**
 * 挂载竖屏提示遮罩：创建（或复用）DOM 节点并绑定窗口尺寸/方向变化监听。
 * 重复调用安全（只绑定一次）。
 */
export function mountRotateHint(): void {
  ensureHintElement();
  syncRotateHint();
  if (mounted && resizeBound) return;
  mounted = true;
  if (!resizeBound) {
    resizeBound = true;
    window.addEventListener('resize', syncRotateHint);
    window.addEventListener('orientationchange', syncRotateHint);
    // 首帧后再同步一次，规避移动端地址栏收放导致的内尺寸抖动
    requestAnimationFrame(syncRotateHint);
  }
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
      return;
    }

    const el = document.documentElement as LegacyFullscreenElement;
    if (typeof el.requestFullscreen === 'function') await el.requestFullscreen();
    else if (typeof el.webkitRequestFullscreen === 'function') await el.webkitRequestFullscreen();
    else return;

    await lockLandscape();
  } catch {
    /* 静默失败：用户可继续以窗口模式游玩 */
  }
}
