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

## Accounts, activity and the admin section

Visitors can browse without an account. Filtering, sorting, searching and comparing open a login pop-up. Logging in uses a code sent by email, with no password. The lock works in the browser: the car data itself (`/api/cars`) is public.

Accounts live in the Supabase project `carnomics`, in the schema `carnomics`. The site can only reach them through the functions at the end of `supabase/migrations/20270102050000_accounts_and_activity.sql`, which check who is calling. The car tables in `public` are separate.

`/admin/` is the admin section. It has no sign up: the main admin creates sub admins there and chooses what each one can do.

### Data model

A snowflake schema in third normal form. `activity_events` is the fact table, and every name or label is stored once in its own table.

```mermaid
erDiagram
  people ||--o| users : "is a"
  people ||--o| admins : "is a"
  account_statuses ||--o{ users : has
  account_statuses ||--o{ admins : has
  admin_roles ||--o{ admins : has
  admins ||--o{ admin_permissions : granted
  permissions ||--o{ admin_permissions : ""
  users ||--o{ visits : makes
  device_types ||--o{ visits : ""
  visits ||--o{ activity_events : contains
  event_types ||--o{ activity_events : ""
  pages ||--o{ activity_events : ""
  cars |o--o{ activity_events : ""
  models ||--o{ cars : ""
  makes ||--o{ models : ""
  categories |o--o{ cars : ""
  activity_events ||--o{ event_attributes : "choices at the time"
  attribute_values ||--o{ event_attributes : ""
  attribute_types ||--o{ attribute_values : "category, budget, ..."
```

### One-time setup

Do these before publishing, because visitors cannot filter, sort or compare until logins work.

1. Apply the migration to the Supabase project.
2. Add the main admin in the Supabase SQL editor, with the real name and a lower-case email address:

   ```sql
   with p as (
     insert into carnomics.people (email, first_name, last_name)
     values ('you@example.com', 'First', 'Last') returning person_id
   )
   insert into carnomics.admins (person_id, role_code) select person_id, 'main_admin' from p;
   ```
3. Set up an email service, because Supabase's own one only writes to members of the Supabase team. [Brevo](https://www.brevo.com) sends 300 emails a day for free. Verify `carnomics.ca` there by adding its DNS records, then enter its SMTP details in Supabase under Authentication > Emails > SMTP Settings. Use a sender such as `no-reply@carnomics.ca`.
4. In Supabase under Authentication > Emails > Templates, set both **Confirm sign up** and **Magic link or OTP** to the contents of `supabase/templates/code.html`, with the subject `Your Carnomics code`.
5. In Supabase under Authentication > Sign In / Providers, keep **Confirm email** on.

To run the site against another Supabase project, set `PUBLIC_SUPABASE_URL` and `PUBLIC_SUPABASE_KEY` (the publishable key) when building.

## Deployment

https://carnomics.ca is served by Firebase Hosting in the Google Cloud project `carnomics-canada`. To publish what is on `main`, run this in [Cloud Shell](https://shell.cloud.google.com):

```sh
rm -rf carnomics-site && git clone --depth 1 https://github.com/gbudhiraja1/carnomics.ca carnomics-site && bash carnomics-site/publish.sh
```

Pushing to `main` also builds a copy on GitHub Pages (`.github/workflows/deploy.yml`), but the domain no longer points there, so a push alone does not change carnomics.ca.
