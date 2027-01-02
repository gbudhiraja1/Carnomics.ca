// Pure helpers shared by the pages, the browser filter script and the tests.

export const CATEGORIES = ['SUV', 'Truck', 'Sedan', 'Hatchback', 'Coupe', 'Minivan', 'Convertible'];

export const CATEGORY_PLURAL = {
  SUV: 'SUVs', Truck: 'Trucks', Sedan: 'Sedans', Hatchback: 'Hatchbacks',
  Coupe: 'Coupes', Minivan: 'Minivans', Convertible: 'Convertibles',
};

export const PRICE_BANDS = [
  { id: 'under-40', label: 'Under $40,000', min: 0, max: 40000 },
  { id: '40-60', label: '$40,000 to $60,000', min: 40000, max: 60000 },
  { id: '60-80', label: '$60,000 to $80,000', min: 60000, max: 80000 },
  { id: 'over-80', label: '$80,000 and up', min: 80000, max: Infinity },
];

export const PROVINCES = {
  AB: 'Alberta', BC: 'British Columbia', MB: 'Manitoba', NB: 'New Brunswick',
  NL: 'Newfoundland and Labrador', NS: 'Nova Scotia', ON: 'Ontario',
  PE: 'Prince Edward Island', QC: 'Quebec', SK: 'Saskatchewan',
};

export const PRICE_BASIS = {
  msrp: 'MSRP, before freight and tax',
  'with-freight': 'Price with freight, before tax',
  from: 'Listed starting price, before tax',
};

export const title = (d) => `${d.year} ${d.make} ${d.model}`;

export const netPrice = (d) => d.price - (d.cash ?? 0);

/** Cash discount as a share of the listed price, or null for finance-only offers. */
export const percentOff = (d) => (d.cash ? (d.cash / d.price) * 100 : null);

export const priceBand = (d) => PRICE_BANDS.find((b) => netPrice(d) >= b.min && netPrice(d) < b.max).id;

/** Last day an offer counts as live. With no stated end date, that is the end of its month. */
export function lastDay(d) {
  if (d.expires) return d.expires;
  const [y, m] = d.month.split('-').map(Number);
  return `${d.month}-${new Date(Date.UTC(y, m, 0)).getUTCDate()}`;
}

/** What the activity log stores about a deal. The price is the one shown, after the discount. */
export const carInfo = (d) => JSON.stringify({
  ref: d.id, year: d.year, make: d.make, model: d.model, trim: d.trim ?? '', category: d.category, price: netPrice(d),
});

/** Today's date in Toronto as YYYY-MM-DD. */
export const today = (now = new Date()) => new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Toronto', year: 'numeric', month: '2-digit', day: '2-digit',
}).format(now);

export const isLive = (d, day) => lastDay(d) >= day;

/** Biggest percentage off first, then finance offers by rate and longest term. */
export function byDiscount(a, b) {
  const pa = percentOff(a) ?? -1;
  const pb = percentOff(b) ?? -1;
  if (pa !== pb) return pb - pa;
  return (a.finance?.rate ?? 99) - (b.finance?.rate ?? 99)
    || (b.finance?.months ?? 0) - (a.finance?.months ?? 0)
    || a.price - b.price;
}

export const availableIn = (d, province) => !d.regions || d.regions === 'national' || d.regions.includes(province);

export function regionLabel(d) {
  if (!d.regions) return 'Region not stated';
  if (d.regions === 'national') return 'Canada-wide';
  if (d.regions.length === 9 && !d.regions.includes('QC')) return 'All provinces except Quebec';
  return d.regions.map((r) => (d.regions.length === 1 ? PROVINCES[r] : r)).join(', ');
}

export const money = (n) => new Intl.NumberFormat('en-CA', {
  style: 'currency', currency: 'CAD', currencyDisplay: 'narrowSymbol', maximumFractionDigits: 0,
}).format(n);

export const longDate = (iso) => new Intl.DateTimeFormat('en-CA', {
  timeZone: 'UTC', month: 'long', day: 'numeric', year: 'numeric',
}).format(new Date(`${iso}T00:00:00Z`));

export const shortDate = (iso) => new Intl.DateTimeFormat('en-CA', {
  timeZone: 'UTC', month: 'short', day: 'numeric',
}).format(new Date(`${iso}T00:00:00Z`));

export const monthName = (ym) => new Intl.DateTimeFormat('en-CA', {
  timeZone: 'UTC', month: 'long', year: 'numeric',
}).format(new Date(`${ym}-01T00:00:00Z`));
