// Talks to Supabase: passwords, emailed codes, and the database functions in supabase/migrations.
import { AuthClient } from '@supabase/auth-js';

const url = import.meta.env.PUBLIC_SUPABASE_URL ?? 'https://icbqcswkiyqpqyatqdxa.supabase.co';
// The publishable key is meant to be public. The database functions check who is calling.
const key = import.meta.env.PUBLIC_SUPABASE_KEY ?? 'sb_publishable_4cSqjpJhZ6Y838s9jjFXWw_fV0CCqG6';

const auth = new AuthClient({
  url: `${url}/auth/v1`, headers: { apikey: key }, storageKey: 'carnomics-session', detectSessionInUrl: false,
});

// Kept at hand because there is no time to look it up while a page is closing.
let token: string | undefined;
auth.onAuthStateChange((_event, session) => { token = session?.access_token; });

export type Admin = { role: 'main_admin' | 'sub_admin'; permissions: string[] };
export type Me = {
  person_id: number; first_name: string; last_name: string; email: string;
  has_password: boolean; user_status: 'active' | 'suspended' | null; admin: Admin | null;
};

export const hasSession = async () => Boolean((await auth.getSession()).data.session);

export const signOut = () => auth.signOut({ scope: 'local' });

export async function rpc<T = void>(name: string, args: object = {}): Promise<T> {
  const { data } = await auth.getSession(); // refreshes the token when it has run out
  const response = await post(name, args, data.session?.access_token);
  const body = await response.json().catch(() => null);
  if (!response.ok) throw new Error(body?.message ?? 'Something went wrong. Try again.');
  return body;
}

/** Sends without waiting for an answer, and still arrives if the page is closing. */
export const send = (name: string, args: object) => void post(name, args, token, true).catch(() => {});

function post(name: string, args: object, bearer?: string, keepalive = false) {
  return fetch(`${url}/rest/v1/rpc/${name}`, {
    method: 'POST', keepalive, body: JSON.stringify(args),
    headers: { apikey: key, 'Content-Type': 'application/json', ...(bearer && { Authorization: `Bearer ${bearer}` }) },
  });
}

export async function logIn(email: string, password: string) {
  const { error } = await auth.signInWithPassword({ email, password });
  if (!error) return;
  if (error.code === 'invalid_credentials' || error.code === 'email_not_confirmed') throw new Error('The email address or password is wrong.');
  if (error.status === 429) throw new Error('Too many tries. Wait a few minutes, then try again.');
  throw new Error('Could not log in. Try again in a few minutes.');
}

/** Saves a new password. Works only after entering an emailed code. */
export async function savePassword(password: string) {
  const { error } = await auth.updateUser({ password });
  // Choosing the old password again is fine.
  if (error && error.code !== 'same_password') {
    throw new Error(error.code === 'weak_password' ? 'That password is too easy to guess. Choose a longer one.' : 'The password could not be saved. Try again.');
  }
  await rpc('password_saved');
}

export class NoAccount extends Error {}

export async function sendCode(email: string, createAccount: boolean) {
  const { error } = await auth.signInWithOtp({ email, options: { shouldCreateUser: createAccount } });
  if (!error) return;
  if (error.code === 'otp_disabled' || error.code === 'signup_disabled') throw new NoAccount('No account uses this email yet. Sign up below.');
  if (error.status === 429) throw new Error('Too many codes were requested. Wait a minute, then try again.');
  if (error.code === 'email_address_invalid' || error.code === 'validation_failed') throw new Error('Check the email address.');
  throw new Error('The code could not be sent. Try again in a few minutes.');
}

export async function verifyCode(email: string, code: string) {
  const { error } = await auth.verifyOtp({ email, token: code, type: 'email' });
  if (error) throw new Error(error.code === 'otp_expired' ? 'That code is wrong or has expired. Check it, or send a new one.' : 'The code could not be checked. Try again.');
}
