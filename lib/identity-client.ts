// Shared browser transport. Credentials and pairing codes are sent only in headers or JSON bodies.
export interface DevicePlayer { id: string; secret: string }
export class IdentityError extends Error {
  constructor(public status: number, message: string, public code?: string) { super(message); }
}
export async function identityCall<T>(path: string, player: DevicePlayer, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch('/api/identity/' + path, {
      method: body === undefined ? 'GET' : 'POST', cache: 'no-store',
      headers: { 'x-player-id': player.id, 'x-player-secret': player.secret, 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch { throw new IdentityError(0, '连不上服务器，检查一下网络'); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new IdentityError(res.status, data.error ?? '登录失败，请再试一次', data.code);
  return data;
}

/** The puzzle games use a small native dialog styled by their existing button/input rules. */
export function devicePrompt(continueHere: (player: DevicePlayer) => Promise<void>) {
  let pending: DevicePlayer | null = null;
  let revision = 0;
  const dialog = document.createElement('dialog');
  dialog.style.cssText = 'box-sizing:border-box;color:var(--ink,var(--text,#f5ead9));background:var(--panel, #242c39);max-width:min(420px,90vw);border:1px solid #a89b86;border-radius:16px;padding:24px';
  dialog.setAttribute('aria-labelledby', 'devicePromptTitle');
  dialog.innerHTML = '<h2 id="devicePromptTitle">已在其他设备上登录</h2><p>同一时间只能在一台设备上玩。要在这台设备继续吗？另一台设备会退出。</p><p role="status"></p><button type="button">在这台设备继续</button>';
  document.body.appendChild(dialog);
  dialog.addEventListener('cancel', (e) => e.preventDefault());
  const button = dialog.querySelector('button')!;
  button.style.cssText = 'background:var(--amber,var(--accent,#f2b134));color:#241d17;border:0;border-radius:10px;padding:10px 16px;font:inherit;cursor:pointer';
  button.onclick = async () => {
    if (!pending) return;
    button.disabled = true;
    const started = revision;
    try {
      await identityCall('takeover', pending, {});
      await continueHere(pending);
      if (started === revision) { pending = null; dialog.close(); }
    } catch (e) { dialog.querySelector('[role="status"]')!.textContent = (e as Error).message; }
    finally { button.disabled = false; }
  };
  return (player: DevicePlayer) => {
    pending = player; revision++;
    if (!dialog.open) { dialog.querySelector('[role="status"]')!.textContent = ''; dialog.showModal(); }
  };
}
