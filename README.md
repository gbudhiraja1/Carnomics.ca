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

## Deployment

Every push to `main` runs the tests, builds the site and deploys it to https://carnomics.ca with GitHub Pages (`.github/workflows/deploy.yml`). In the repository's Settings > Pages, Source must be set to GitHub Actions.
