// Runs the forms in components/AuthForm.astro.
import { logIn, NoAccount, rpc, savePassword, sendCode, verifyCode, type Me } from './backend';
import { phoneNumber } from './phone.mjs';

type Options = {
  /** Called once the person has proven who they are. Null means there is no Carnomics account for it yet. */
  load: () => Promise<Me | null>;
  done: (me: Me, isNew: boolean) => void;
};
type Step = 'login' | 'forgot' | 'signup' | 'code' | 'password';
type Start = 'login' | 'forgot' | 'signup';

export function startAuthForm(root: HTMLElement, { load, done }: Options) {
  const admin = 'admin' in root.dataset;
  const form = (step: Step) => root.querySelector<HTMLFormElement>(`[data-step="${step}"]`)!;
  const message = root.querySelector<HTMLElement>('.auth-message')!;
  const resend = root.querySelector<HTMLButtonElement>('[data-resend]')!;
  const field = (step: Step, name: string) => form(step).elements.namedItem(name) as HTMLInputElement;
  let from: 'forgot' | 'signup' = 'signup';
  let email = '';
  let isNew = false;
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

  function reset(step: Start, text?: string) {
    verified = false;
    for (const input of root.querySelectorAll<HTMLInputElement>('[type="password"]')) input.value = '';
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

  async function askForCode(step: 'forgot' | 'signup') {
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
    isNew = true;
    passwordOrDone((await load())!);
  }

  const passwordOrDone = (me: Me) => (me.has_password ? done(me, isNew) : askPassword(me));

  function askPassword(me: Me) {
    field('password', 'email').value = me.email;
    show('password');
  }

  onSubmit('login', async () => {
    email = field('login', 'email').value.trim().toLowerCase();
    await logIn(email, field('login', 'password').value);
    const me = await load();
    if (me) return done(me, false);
    // The sign up stopped halfway, so it has to be finished with a code.
    field('forgot', 'email').value = email;
    show('forgot', 'Your sign up is not finished. Get a code to finish it.');
  });

  onSubmit('forgot', async () => {
    try {
      await askForCode('forgot');
    } catch (error) {
      if (!(error instanceof NoAccount)) throw error;
      field('signup', 'email').value = field('forgot', 'email').value;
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
    if (from === 'signup') {
      if (!me?.user_status) return finishSignUp();
      // They already had an account, and the code proves it is theirs.
      return passwordOrDone(me);
    }
    if (me) return askPassword(me);
    field('signup', 'email').value = email;
    field('signup', 'email').readOnly = true;
    show('signup', 'Your email is verified. Add your details to finish.');
  });

  onSubmit('password', async () => {
    const password = field('password', 'password').value;
    if (password !== field('password', 'confirm').value) throw new Error('The two passwords are not the same.');
    await savePassword(password);
    done((await load())!, isNew);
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
    button.addEventListener('click', () => {
      if (button.dataset.go === 'forgot') field('forgot', 'email').value = field('login', 'email').value;
      reset(button.dataset.go === 'back' ? from : button.dataset.go as Start);
    });
  }

  return { reset, askPassword };
}
