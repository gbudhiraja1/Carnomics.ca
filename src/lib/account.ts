// Who is logged in on the public site, and the pop-up that asks visitors to log in.
import { hasSession, rpc, signOut, type Me } from './backend';

const CACHE = 'carnomics-me';
let me: Me | null = null;
let afterLogin: (() => void) | undefined;

export const currentUser = () => me;

/** Sub admins and the main admin can use the site's features without a separate user account. */
const canUse = (m: Me | null) => Boolean(m?.has_password && (m.user_status === 'active' || (m.admin && !m.user_status)));

export const loggedIn = () => canUse(me);

export function setMe(next: Me | null) {
  me = next;
  if (next) sessionStorage.setItem(CACHE, JSON.stringify(next));
  else sessionStorage.removeItem(CACHE);
  document.documentElement.dataset.account = loggedIn() ? 'in' : 'out';
  for (const body of document.querySelectorAll<HTMLElement>('.gate-body')) body.inert = !loggedIn();
  document.dispatchEvent(new Event('account'));
}

/** Runs now and whenever someone logs in. */
export function onLogin(fn: () => void) {
  if (loggedIn()) fn();
  document.addEventListener('account', () => { if (loggedIn()) fn(); });
}

/** Loads the signed-in person. Throws when their account is suspended. Null means the sign up is not finished. */
export async function loadMe() {
  const found = await rpc<Me | null>('get_me');
  if (found?.user_status === 'suspended') {
    await logOut();
    throw new Error('This account is suspended.');
  }
  setMe(found);
  return found;
}

export async function logOut() {
  await signOut();
  setMe(null);
}

export const ready = (async () => {
  if (!(await hasSession())) return setMe(null);
  const cached = sessionStorage.getItem(CACHE);
  if (cached) setMe(JSON.parse(cached));
  const fresh = loadMe().then(() => {}, () => { if (!me) setMe(null); });
  if (!cached) await fresh;
})();

/** Runs the action, after asking the visitor to log in when needed. */
export async function requireLogin(action?: () => void) {
  await ready;
  if (loggedIn()) return action?.();
  afterLogin = action;
  document.dispatchEvent(new CustomEvent('open-auth', { detail: { mode: 'login', asked: true } }));
}

export function finishLogin() {
  const action = afterLogin;
  afterLogin = undefined;
  action?.();
}

export const forgetAction = () => { afterLogin = undefined; };
