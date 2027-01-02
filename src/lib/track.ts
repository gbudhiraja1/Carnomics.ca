// Records what logged-in users do, for the admin section. Nothing is recorded for visitors who are not logged in.
import { currentUser, loggedIn, ready } from './account';
import { send } from './backend';

type Choices = Record<string, string | undefined>;
type Car = { ref: string; year: number; make: string; model: string; trim: string; category: string; price: number | null };

const VISIT = 'carnomics-visit';
let queue: { type: string; page: string; at: number; car?: Car; attributes: Choices }[] = [];
let timer: ReturnType<typeof setTimeout> | undefined;
let choices: () => Choices = () => ({});

/** Tells the tracker which filters are active, so that every event on the page carries them. */
export const trackChoices = (fn: () => Choices) => { choices = fn; };

let known = false; // whether it is settled who is logged in
ready.then(() => { known = true; });
const isUser = () => loggedIn() && currentUser()!.user_status === 'active';

export function track(type: string, attributes: Choices = {}, car?: Car) {
  if (known && !isUser()) return;
  const active = Object.entries({ ...choices(), ...attributes }).filter(([, v]) => v);
  queue.push({ type, page: location.pathname, at: Date.now(), car, attributes: Object.fromEntries(active) });
  timer ??= setTimeout(flush, 1500);
}

export function flush() {
  clearTimeout(timer);
  timer = undefined;
  if (isUser()) {
    let visit = sessionStorage.getItem(VISIT);
    if (!visit) sessionStorage.setItem(VISIT, visit = crypto.randomUUID());
    for (let i = 0; i < queue.length; i += 50) {
      send('record_activity', {
        visit,
        device: matchMedia('(pointer: fine)').matches ? 'desktop' : Math.min(screen.width, screen.height) < 600 ? 'mobile' : 'tablet',
        events: queue.slice(i, i + 50).map(({ at, ...event }) => ({ ...event, ago_ms: Date.now() - at })),
      });
    }
  }
  queue = [];
}

export const endVisit = () => { flush(); sessionStorage.removeItem(VISIT); };

/** Starts recording page views and clicks on this page. */
export async function startTracking() {
  addEventListener('pagehide', flush);
  document.addEventListener('click', (e) => {
    const target = (e.target as Element).closest<HTMLElement>('a, button');
    if (!target || target.closest('[data-no-track]')) return;
    const car = target.closest<HTMLElement>('[data-car]')?.dataset.car;
    if (car) return track('car_click', {}, JSON.parse(car));
    const label = target.textContent!.replace(/\s+/g, ' ').trim() || target.querySelector('img')?.alt;
    track('click', { clicked: label, ...JSON.parse(target.dataset.choice ?? '{}') });
  }, true);
  await ready;
  const viewed = document.querySelector<HTMLElement>('[data-car-page]')?.dataset.carPage;
  if (viewed) track('car_view', {}, JSON.parse(viewed));
  else track('page_view');
}
