# Customer profile (name and main phone)

Status: built, migration `20270214000100_customer_account_profile.sql` applied to production. Never seen in a browser yet.

## Data
- `customer_accounts.display_name`, `phone_e164` (`+` and 7 to 15 digits), `phone_country` (ISO alpha-2). All nullable. Phone and country are both set or both null.
- Name: 1 to 120 code points; no control, format, invisible or bidi characters; at least one letter or digit.
- Write path: `customer_profile_set(token_hash, version, profile jsonb)`, `service_role` only. Optimistic `version`, shared with the language preference. Statuses: `ok`, `none`, `invalid`, `conflict` (carries `version`).
- Full replace: the keys `name`, `phone`, `phoneCountry` are all required (string or null). A missing key is `invalid`.
- `customer_session_get` and `customer_data_export` return the three fields. `customer_account_erase` removes them with the row.

## App
- Validation and normalisation (NFC, phone and country calling code must match): `src/lib/site/shop/account/account-profile-types.ts`.
- Settings card: `settings-profile.tsx`. After a save the `AccountSession` cache takes the new `version` (`applyProfileOutcome`).
- Greeting: first name only ("Olá Daniel"); falls back to the e-mail. The account page `signedInAs` line keeps the e-mail.
- Checkout: name and phone prefill from the profile; a saved address name wins. The "save to my account" box shows only while the profile has no name and is checked by default. The save never blocks payment; checkout pricing and the server input are unchanged. The phone country comes from the number itself.

## Pending
- Per-session rate limit (today per IP only), retention of inactive accounts, `currency` missing from the data export.
- Transactional e-mails with the name; E.164 hardening of the checkout phone field.
- Regenerate `database.types.ts` with a local database (`npm run db:types`); the installed CLI output differs from the committed format when run against the remote.
- `supabase/tests/L104.sql` has never been executed.
- Visual review at 360, 768 and 1280 px.
