// Account menu, login pop-up and locked features on every public page.
import { currentUser, finishLogin, forgetAction, loadMe, loggedIn, logOut, ready, requireLogin } from './account';
import { startAuthForm } from './auth-form';
import { endVisit, startTracking, track } from './track';

const popup = document.querySelector<HTMLDialogElement>('#auth-popup')!;
const why = popup.querySelector<HTMLElement>('[data-why]')!;
const popupForm = startAuthForm(popup.querySelector<HTMLElement>('[data-auth-form]')!, {
  load: loadMe,
  done: (_me, isNew) => {
    track(isNew ? 'sign_up' : 'log_in');
    popup.close();
    finishLogin();
  },
});

function open(mode: 'login' | 'signup', asked = false) {
  why.hidden = !asked;
  if (!popup.open) popup.showModal();
  popupForm.reset(mode);
}
document.addEventListener('open-auth', (e) => {
  const { mode, asked } = (e as CustomEvent).detail;
  open(mode, asked);
});
popup.querySelector('[data-close]')!.addEventListener('click', () => { forgetAction(); popup.close(); });
popup.addEventListener('cancel', forgetAction);
// Leaving before choosing a password ends the session. "Forgot your password?" picks it up again.
popup.addEventListener('close', () => { if (currentUser() && !loggedIn()) logOut(); });
ready.then(() => {
  const me = currentUser();
  if (!me || me.has_password) return;
  open('login');
  popupForm.askPassword(me);
});

// On /login/ and /signup/ the form is on the page itself.
const pageForm = document.querySelector<HTMLElement>('main [data-auth-form]');
if (pageForm) {
  startAuthForm(pageForm, {
    load: loadMe,
    done: (_me, isNew) => {
      track(isNew ? 'sign_up' : 'log_in');
      location.assign('/deals/');
    },
  });
} else {
  for (const link of document.querySelectorAll<HTMLElement>('[data-auth]')) {
    link.addEventListener('click', (e) => {
      e.preventDefault();
      forgetAction();
      open(link.dataset.auth as 'login' | 'signup');
    });
  }
}

// Locked controls do not receive clicks, so a click on one lands on the gate around it.
for (const gate of document.querySelectorAll<HTMLElement>('.gate')) {
  gate.addEventListener('click', () => { if (!loggedIn()) requireLogin(); });
}

function showAccount() {
  const me = currentUser();
  document.querySelector('[data-hello]')!.textContent = me ? `Hi, ${me.first_name}` : '';
  document.querySelector<HTMLElement>('[data-admin-link]')!.hidden = !me?.admin;
}
document.addEventListener('account', showAccount);
showAccount();

document.querySelector('[data-log-out]')!.addEventListener('click', async () => {
  track('log_out');
  endVisit();
  await logOut();
  location.reload();
});

startTracking();
