// 畫面下方的短暫提示，可以帶一個動作按鈕（例如「復原」）

const el = document.getElementById('toast');
const msgEl = document.getElementById('toast-msg');
const actionEl = document.getElementById('toast-action');
let timer = 0;
let action = null;

function hide() {
  clearTimeout(timer);
  el.hidden = true;
  action = null;
}

actionEl.addEventListener('click', () => {
  const fn = action;
  hide();
  fn?.();
});

export function toast(message, { actionLabel, onAction, duration = 3500 } = {}) {
  clearTimeout(timer);
  msgEl.textContent = message;
  action = onAction ?? null;
  actionEl.hidden = !actionLabel;
  actionEl.textContent = actionLabel ?? '';
  el.hidden = false;
  timer = setTimeout(hide, actionLabel ? Math.max(duration, 5000) : duration);
}
