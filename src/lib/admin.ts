// The admin section at /admin/. The database checks every request again, so hiding a button here is only for convenience.
import { hasSession, rpc, signOut, type Admin, type Me } from './backend';
import { startAuthForm } from './auth-form';
import { toCsv } from './csv.mjs';
import { today } from './deals.mjs';

type User = { person_id: number; first_name: string; last_name: string; email: string; phone: string; status: string; joined_at: string; last_active_at: string | null };
type Activity = {
  event_id: number; occurred_at: string; person_id: number; first_name: string; last_name: string; email: string; phone: string;
  event: string; page: string; device: string; visit_id: string; car_year: number | null; car_make: string | null; car_model: string | null;
  car_trim: string | null; car_category: string | null; car_price: number | null; attributes: Record<string, string>;
};
type AdminRow = Admin & { person_id: number; first_name: string; last_name: string; email: string; status: string; has_logged_in: boolean };

const CHOICES: Record<string, string> = {
  category: 'Category', budget: 'Budget', make: 'Make', year: 'Year', search: 'Search', fuel: 'Fuel', province: 'Province',
  offer_type: 'Offer type', km_per_year: 'Km per year', lease_months: 'Lease months', finance_months: 'Finance months',
  sort: 'Sort by', order: 'Sort order', changed: 'Changed', clicked: 'Clicked on',
};

const $ = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
const message = $('#message');
const panel = $('#panel');
let admin: Admin;
const can = (permission: string) => admin.permissions.includes(permission);

const fullName = (p: { first_name: string; last_name: string }) => `${p.first_name} ${p.last_name}`;
const date = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('en-CA', { timeZone: 'America/Toronto' }) : 'Never');

function el(tag: string, props: object = {}, ...children: (Node | string)[]) {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...children);
  return e;
}
const action = (label: string, run: () => Promise<void>) =>
  el('button', { type: 'button', className: 'link', textContent: label, onclick: () => attempt(run) });

/** Runs something and shows the reason if it fails. */
async function attempt(run: () => Promise<void>) {
  message.hidden = true;
  try {
    await run();
  } catch (error) {
    message.textContent = (error as Error).message;
    message.hidden = false;
  }
}

function confirm(title: string, text: string, button: string): Promise<boolean> {
  const dialog = $<HTMLDialogElement>('#confirm');
  dialog.querySelector('h2')!.textContent = title;
  dialog.querySelector('p')!.textContent = text;
  dialog.querySelector('[value="yes"]')!.textContent = button;
  dialog.returnValue = '';
  dialog.showModal();
  return new Promise((done) => dialog.addEventListener('close', () => done(dialog.returnValue === 'yes'), { once: true }));
}

// Users ------------------------------------------------------------------------------------------

const PAGE = 50;
let userOffset = 0;

async function loadUsers() {
  const search = new FormData($<HTMLFormElement>('#user-search')).get('search');
  const { total, users } = await rpc<{ total: number; users: User[] }>('admin_list_users', { search, row_offset: userOffset });
  $('#user-count').textContent = total ? `${userOffset + 1} to ${userOffset + users.length} of ${total} users` : 'No users found.';
  $<HTMLButtonElement>('#user-prev').disabled = userOffset === 0;
  $<HTMLButtonElement>('#user-next').disabled = userOffset + PAGE >= total;
  $('#user-rows').replaceChildren(...users.map((u) => {
    const actions = el('div', { className: 'admin-actions' });
    if (can('view_activity')) {
      actions.append(action('See activity', async () => { showOnly(u); await openTab('activity'); }));
    }
    if (can('manage_users')) {
      const suspended = u.status === 'suspended';
      actions.append(
        action(suspended ? 'Reactivate' : 'Suspend', async () => {
          await rpc('admin_set_user_status', { person: u.person_id, status: suspended ? 'active' : 'suspended' });
          await loadUsers();
        }),
        action('Delete', async () => {
          if (!await confirm(`Delete ${fullName(u)}?`, 'This removes their account and all their recorded activity. It cannot be undone.', 'Delete user')) return;
          await rpc('admin_delete_user', { person: u.person_id });
          await loadUsers();
        }),
      );
    }
    return el('tr', {},
      el('td', {}, fullName(u)), el('td', {}, u.email), el('td', { className: 'nowrap' }, u.phone),
      el('td', { className: 'nowrap' }, date(u.joined_at)), el('td', { className: 'nowrap' }, date(u.last_active_at)),
      el('td', {}, u.status === 'suspended' ? 'Suspended' : 'Active'), el('td', {}, actions));
  }));
}
$('#user-search').addEventListener('submit', (e) => { e.preventDefault(); userOffset = 0; attempt(loadUsers); });
$('#user-prev').addEventListener('click', () => { userOffset -= PAGE; attempt(loadUsers); });
$('#user-next').addEventListener('click', () => { userOffset += PAGE; attempt(loadUsers); });

// User activity ----------------------------------------------------------------------------------

const dates = $<HTMLFormElement>('#dates');
const from = dates.elements.namedItem('from') as HTMLInputElement;
const to = dates.elements.namedItem('to') as HTMLInputElement;
const more = $('#activity-more');
let person: number | null = null;
let oldest: number | null = null;
to.value = today();
from.value = today(new Date(Date.now() - 6 * 86400000));

function showOnly(user: User | null) {
  person = user?.person_id ?? null;
  $('#one-user').hidden = !user;
  if (user) $('#one-user b').textContent = fullName(user);
}
$('#one-user button').addEventListener('click', () => { showOnly(null); attempt(() => loadActivity()); });

function range() {
  if (from.value > to.value) throw new Error('The first date must be before the last date.');
  return { from_date: from.value, to_date: to.value, person };
}

const carName = (a: Activity) => (a.car_make ? [a.car_year, a.car_make, a.car_model, a.car_trim].filter(Boolean).join(' ') : '');
const dollars = (n: number) => `$${Math.round(n).toLocaleString('en-CA')}`;

async function loadActivity(older = false) {
  if (!can('view_activity')) return;
  const rows = await rpc<Activity[]>('admin_activity', { ...range(), before_event: older ? oldest : null });
  oldest = rows.at(-1)?.event_id ?? oldest;
  more.hidden = rows.length < 100;
  const body = $('#activity-rows');
  if (!older) body.replaceChildren();
  body.append(...rows.map((a) => {
    const choices = Object.keys(CHOICES).filter((k) => a.attributes[k]).map((k) => `${CHOICES[k]}: ${a.attributes[k]}`);
    const car = el('td', {}, carName(a));
    if (a.car_make) car.append(el('small', {}, [a.car_category, a.car_price != null && dollars(a.car_price)].filter(Boolean).join(', ')));
    return el('tr', {},
      el('td', { className: 'nowrap' }, a.occurred_at), el('td', {}, fullName(a), el('small', {}, a.email)), el('td', {}, a.event),
      car, el('td', {}, choices.join(', ')), el('td', {}, a.page), el('td', {}, a.device));
  }));
  $('#activity-note').textContent = body.children.length ? '' : 'No activity in these dates.';
}
dates.addEventListener('submit', (e) => { e.preventDefault(); attempt(() => loadActivity()); });
more.addEventListener('click', () => attempt(() => loadActivity(true)));

const COLUMNS: [string, (a: Activity) => unknown][] = [
  ['Date', (a) => a.occurred_at.slice(0, 10)], ['Time (Toronto)', (a) => a.occurred_at.slice(11)],
  ['First name', (a) => a.first_name], ['Last name', (a) => a.last_name], ['Email', (a) => a.email], ['Phone', (a) => a.phone],
  ['Action', (a) => a.event], ['Page', (a) => a.page],
  ['Car year', (a) => a.car_year], ['Car make', (a) => a.car_make], ['Car model', (a) => a.car_model], ['Car trim', (a) => a.car_trim],
  ['Car category', (a) => a.car_category], ['Car price', (a) => a.car_price],
  ...Object.entries(CHOICES).map(([code, label]): [string, (a: Activity) => unknown] => [`Chosen: ${label}`, (a) => a.attributes[code]]),
  ['Device', (a) => a.device], ['Visit', (a) => a.visit_id],
];

const exportButton = $<HTMLButtonElement>('#export');
exportButton.addEventListener('click', () => attempt(async () => {
  const wanted = range();
  const note = $('#activity-note');
  const rows: Activity[] = [];
  exportButton.disabled = true;
  try {
    for (;;) {
      const batch = await rpc<Activity[]>('admin_export_activity', { ...wanted, before_event: rows.at(-1)?.event_id ?? null });
      rows.push(...batch);
      if (batch.length < 2000) break;
      note.textContent = `Collecting activity: ${rows.length.toLocaleString('en-CA')} rows so far.`;
    }
  } finally {
    exportButton.disabled = false;
    note.textContent = '';
  }
  if (!rows.length) {
    note.textContent = 'No activity in these dates, so there is nothing to export.';
    return;
  }
  const link = el('a', {
    href: URL.createObjectURL(new Blob([toCsv(COLUMNS, rows)], { type: 'text/csv' })),
    download: `carnomics-activity-${wanted.from_date}-to-${wanted.to_date}.csv`,
  });
  link.click();
  note.textContent = `Exported ${rows.length.toLocaleString('en-CA')} rows.`;
}));

// Admins -----------------------------------------------------------------------------------------

const newAdmin = $<HTMLFormElement>('#new-admin');
const ticked = (root: HTMLElement) => [...root.querySelectorAll<HTMLInputElement>('input:checked')].map((i) => i.value);

async function loadAdmins() {
  const admins = await rpc<AdminRow[]>('admin_list_admins');
  $('#admin-list').replaceChildren(...admins.map((a) => {
    const suspended = a.status === 'suspended';
    const notes = [a.role === 'main_admin' ? 'Main admin, can do everything' : 'Sub admin', suspended && 'Suspended', !a.has_logged_in && 'Has not logged in yet'];
    const item = el('li', {}, el('div', {}, el('h3', {}, fullName(a)), el('p', { className: 'muted' }, [a.email, ...notes].filter(Boolean).join(' · '))));
    if (a.role === 'main_admin') return item;
    const access = newAdmin.querySelector('fieldset')!.cloneNode(true) as HTMLElement;
    for (const box of access.querySelectorAll('input')) {
      box.checked = a.permissions.includes(box.value);
      box.addEventListener('change', () => attempt(async () => {
        try {
          await rpc('admin_set_sub_admin_permissions', { person: a.person_id, permissions: ticked(access) });
        } catch (error) {
          box.checked = !box.checked;
          throw error;
        }
      }));
    }
    item.append(access, el('div', { className: 'admin-actions' },
      action(suspended ? 'Reactivate' : 'Suspend', async () => {
        await rpc('admin_set_sub_admin_status', { person: a.person_id, status: suspended ? 'active' : 'suspended' });
        await loadAdmins();
      }),
      action('Remove admin access', async () => {
        if (!await confirm(`Remove ${fullName(a)}?`, 'They will no longer be able to use the admin section. You can create them again later.', 'Remove access')) return;
        await rpc('admin_remove_sub_admin', { person: a.person_id });
        await loadAdmins();
      })));
    return item;
  }));
}
newAdmin.addEventListener('submit', (e) => {
  e.preventDefault();
  const values = new FormData(newAdmin);
  attempt(async () => {
    await rpc('admin_create_sub_admin', {
      first_name: values.get('first'), last_name: values.get('last'), email: values.get('email'), permissions: ticked(newAdmin),
    });
    newAdmin.reset();
    await loadAdmins();
  });
});

// Tabs and login ---------------------------------------------------------------------------------

const TABS: Record<string, { allowed: () => boolean; load: () => Promise<void> }> = {
  users: { allowed: () => can('view_users'), load: loadUsers },
  activity: { allowed: () => can('view_activity') || can('export_activity'), load: () => loadActivity() },
  admins: { allowed: () => admin.role === 'main_admin', load: loadAdmins },
};

async function openTab(name: string) {
  for (const s of document.querySelectorAll<HTMLElement>('[data-panel]')) s.hidden = s.dataset.panel !== name;
  for (const t of document.querySelectorAll<HTMLElement>('[data-tab]')) {
    if (t.dataset.tab === name) t.setAttribute('aria-current', 'true');
    else t.removeAttribute('aria-current');
  }
  await TABS[name].load();
}

function openPanel(me: Me) {
  admin = me.admin!;
  $('#login').hidden = true;
  panel.hidden = false;
  $('#who').hidden = false;
  $('#who span').textContent = fullName(me);
  for (const part of document.querySelectorAll<HTMLElement>('[data-needs]')) part.hidden = !can(part.dataset.needs!);
  for (const tab of document.querySelectorAll<HTMLElement>('[data-tab]')) {
    tab.hidden = !TABS[tab.dataset.tab!].allowed();
    tab.onclick = () => attempt(() => openTab(tab.dataset.tab!));
  }
  const first = Object.keys(TABS).find((name) => TABS[name].allowed());
  attempt(async () => {
    if (!first) throw new Error('Your account has no access yet. Ask the main admin to give you access.');
    await openTab(first);
  });
}

async function loadAdmin() {
  const me = await rpc<Me | null>('get_me');
  if (me?.admin) return me;
  if (!me?.user_status) await signOut();
  throw new Error('This email address does not have admin access.');
}

$('#log-out').addEventListener('click', async () => { await signOut(); sessionStorage.clear(); location.reload(); });

const loginForm = startAuthForm($('#login [data-auth-form]'), { load: loadAdmin, done: openPanel });
if (await hasSession()) {
  try {
    const me = await loadAdmin();
    if (me.has_password) openPanel(me);
    else {
      $('#login').hidden = false;
      loginForm.askPassword(me);
    }
  } catch {
    $('#login').hidden = false;
  }
} else {
  $('#login').hidden = false;
}
