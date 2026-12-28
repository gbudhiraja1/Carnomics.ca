# Carnomics

A website for finding the biggest discounts on new cars in Canada, by category, price and month.

## Run it

Needs Node 22.23.4 or newer in the 22 line, or a later version Astro supports.

```sh
npm install
npm run dev      # local site with live reload
npm test         # checks the deal data and calculations
npm run build    # static site in dist/
```

The build is plain static files, so any static host can serve it.

## Update the deals

All offers are in `src/data/deals.json`. Each one needs:

| Field | Meaning |
|---|---|
| `price`, `priceBasis` | Price before the discount. `msrp`, `with-freight` or `from` (a starting price) |
| `cash` | Cash discount in dollars, or `null` for a financing offer |
| `finance` | `{ "rate": 0, "months": 60 }`, or `null` |
| `regions` | `"national"`, a list of province codes, or `null` if the source does not say |
| `expires` | Last day of the offer, or `null` if the source does not say |
| `month` | Month the offer is listed for, such as `2026-12` |
| `sources` | Links that support the price and the offer |

Do not add an offer without a source. Offers disappear from the site after `expires`, or at the end of `month` when `expires` is `null`. Run `npm test` after editing.

## Compare cars page

`/cars/` (`src/pages/cars.astro`) shows live data from the Carnomics app, a separate service on Google Cloud Run. That app also serves `/upload`, where new Excel files are loaded. `firebase.json` sends `/api/**` and `/upload` to it, and everything else comes from this repository. In `npm run dev`, `/cars/` opens without data because `/api` is not available there.

## Deployment

https://carnomics.ca is served by Firebase Hosting in the Google Cloud project `carnomics-canada`. To publish what is on `main`, run this in [Cloud Shell](https://shell.cloud.google.com):

```sh
rm -rf carnomics-site && git clone --depth 1 https://github.com/gbudhiraja1/carnomics.ca carnomics-site && bash carnomics-site/publish.sh
```

Pushing to `main` also builds a copy on GitHub Pages (`.github/workflows/deploy.yml`), but the domain no longer points there, so a push alone does not change carnomics.ca.
