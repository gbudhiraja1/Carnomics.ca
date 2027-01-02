// Runs the forms in components/AuthForm.astro.
import { NoAccount, rpc, sendCode, verifyCode, type Me } from './backend';
import { phoneNumber } from './phone.mjs';

type Options = {
  /** Called once the email address is verified. Null means there is no Carnomics account for it yet. */
  load: () => Promise<Me | null>;
  done: (me: Me, isNew: boolean) => void;
};
type Step = 'login' | 'signup' | 'code';

export function startAuthForm(root: HTMLElement, { load, done }: Options) {
  const admin = 'admin' in root.dataset;
  const form = (step: Step) => root.querySelector<HTMLFormElement>(`[data-step="${step}"]`)!;
  const message = root.querySelector<HTMLElement>('.auth-message')!;
  const resend = root.querySelector<HTMLButtonElement>('[data-resend]')!;
  const field = (step: Step, name: string) => form(step).elements.namedItem(name) as HTMLInputElement;
  let from: 'login' | 'signup' = 'login';
  let email = '';
  let verified = false; // the address is verified, and only the sign-up details are missing

  function say(text = '') {
    message.textContent = text;
    message.hidden = !text;
  }

  function show(step: Step, text?: string) {
    for (const s of root.querySelectorAll<HTMLFormElement>('[data-step]')) s.hidden = s.dataset.step !== step;
    say(text);
    const first = [...form(step).querySelectorAll<HTMLInputElement>('input')].find((i) => !i.value && !i.readOnly);
    first?.focus();
  }

  function reset(step: 'login' | 'signup', text?: string) {
    verified = false;
    if (!admin) field('signup', 'email').readOnly = false;
    show(step, text);
  }

  /** Stops double submits and shows what went wrong. */
  function onSubmit(step: Step, action: () => Promise<void>) {
    form(step).addEventListener('submit', async (e) => {
      e.preventDefault();
      const button = form(step).querySelector<HTMLButtonElement>('[type="submit"]')!;
      if (button.disabled) return;
      button.disabled = true;
      say();
      try {
        await action();
      } catch (error) {
        say((error as Error).message);
      } finally {
        button.disabled = false;
      }
    });
  }

  function waitToResend() {
    let left = 60;
    resend.disabled = true;
    const tick = () => {
      resend.textContent = left ? `Send a new code in ${left} s` : 'Send a new code';
      resend.disabled = left > 0;
      if (left-- > 0) setTimeout(tick, 1000);
    };
    tick();
  }

  async function askForCode(step: 'login' | 'signup') {
    from = step;
    email = field(step, 'email').value.trim().toLowerCase();
    await sendCode(email, step === 'signup' || admin);
    field('code', 'code').value = '';
    root.querySelector('[data-address]')!.textContent = email;
    show('code');
    waitToResend();
  }

  async function finishSignUp() {
    const value = (name: string) => field('signup', name).value.trim();
    await rpc('complete_signup', { first_name: value('first'), last_name: value('last'), phone: phoneNumber(value('phone')) });
    done((await load())!, true);
  }

  onSubmit('login', async () => {
    try {
      await askForCode('login');
    } catch (error) {
      if (!(error instanceof NoAccount)) throw error;
      field('signup', 'email').value = field('login', 'email').value;
      show('signup', error.message);
    }
  });

  if (!admin) {
    onSubmit('signup', async () => {
      if (!phoneNumber(field('signup', 'phone').value)) throw new Error('Check the phone number. Include the area code.');
      if (verified) await finishSignUp();
      else await askForCode('signup');
    });
  }

  onSubmit('code', async () => {
    if (!verified) await verifyCode(email, field('code', 'code').value.replace(/\s/g, ''));
    verified = true; // a code works once, so a retry after a lost connection must skip it
    const me = await load();
    if (me && (me.user_status || admin || from === 'login')) return done(me, false);
    if (from === 'signup') return finishSignUp();
    field('signup', 'email').value = email;
    field('signup', 'email').readOnly = true;
    show('signup', 'Your email is verified. Add your details to finish.');
  });

  resend.addEventListener('click', async () => {
    say();
    try {
      await sendCode(email, from === 'signup' || admin);
      waitToResend();
    } catch (error) {
      say((error as Error).message);
    }
  });

  for (const button of root.querySelectorAll<HTMLElement>('[data-go]')) {
    button.addEventListener('click', () => reset(button.dataset.go === 'back' ? from : button.dataset.go as 'login' | 'signup'));
  }

  return { reset };
}
