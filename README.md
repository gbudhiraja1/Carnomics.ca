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

Visitors can browse without an account. Filtering, sorting, searching and comparing open a login pop-up. Signing up sends one code by email, and then the visitor creates a password. After that they log in with their email address and password. A new code is sent only to reset a forgotten password. The lock works in the browser: the car data itself (`/api/cars`) is public.

Accounts live in the Supabase project `carnomics`, in the schema `carnomics`. The site can only reach them through functions in `supabase/migrations/`, which check who is calling. The car tables in `public` are separate.

`/admin/` is the admin section. It has no sign up: the main admin creates sub admins there and chooses what each one can do. Admins create their password through **First time here, or forgot your password?**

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

1. Apply the files in `supabase/migrations/` to the Supabase project, in order.
2. Add the main admin in the Supabase SQL editor, with the real name and a lower-case email address:

   ```sql
   with p as (
     insert into carnomics.people (email, first_name, last_name)
     values ('you@example.com', 'First', 'Last') returning person_id
   )
   insert into carnomics.admins (person_id, role_code) select person_id, 'main_admin' from p;
   ```
3. Set up [Zoho CPaaS](https://cpaas.zohocloud.ca/), Zoho's service for login codes. It was called ZeptoMail until recently, and some pages still say so. The Zoho account is on the Canadian data centre, so use the `zohocloud.ca` address and not `zoho.com`. Supabase's own email service only writes to members of the Supabase team, and Zoho Mail [does not allow automated email](https://www.zoho.com/mail/help/usage-policy.html).
   1. Log in to <https://cpaas.zohocloud.ca/> with the Zoho account and add the domain `carnomics.ca`. This is needed even if the domain is already used in Zoho Mail.
   2. Zoho shows a DKIM (TXT) record and a CNAME record. Add both where the domain's DNS is managed, then click Verify. It can take up to 48 hours.
   3. Fill in the Customer Validation form. Until Zoho approves the account, which takes about 2 business days, it sends at most 100 emails a day.
   4. Open the Agent, then SMTP/API > SMTP, and keep that page open for the password.
   5. In Supabase under Authentication > Emails > SMTP Settings, turn on custom SMTP and enter:

      | Setting | Value |
      |---|---|
      | Sender email | `info@carnomics.ca` |
      | Sender name | `Carnomics` |
      | Host | `smtp.zeptomail.ca` |
      | Port | `587` |
      | Username | `emailapikey` |
      | Password | The password shown on Zoho's SMTP tab. If logins fail with error 535, select and copy it by hand, because Zoho's copy button may not work. Never put it in this repository. |
4. In Supabase under Authentication > Emails > Templates, set both **Confirm sign up** and **Magic link or OTP** to the contents of `supabase/templates/code.html`, with the subject `Your Carnomics code`.
5. In Supabase under Authentication > Rate Limits, raise the limit of 30 emails an hour. Every sign up and password reset uses one.
6. In Supabase under Authentication > Sign In / Providers, keep **Confirm email** on.

To run the site against another Supabase project, set `PUBLIC_SUPABASE_URL` and `PUBLIC_SUPABASE_KEY` (the publishable key) when building.

## Deployment

https://carnomics.ca is served by Firebase Hosting in the Google Cloud project `carnomics-canada`. To publish what is on `main`, run this in [Cloud Shell](https://shell.cloud.google.com):

```sh
rm -rf carnomics-site && git clone --depth 1 https://github.com/gbudhiraja1/carnomics.ca carnomics-site && bash carnomics-site/publish.sh
```

To try a branch at a temporary test address first, add `--branch <name>` to the `git clone` command and `preview` after `publish.sh`. The test address uses the live database.

Pushing to `main` also builds a copy on GitHub Pages (`.github/workflows/deploy.yml`), but the domain no longer points there, so a push alone does not change carnomics.ca.
