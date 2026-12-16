# Google Play billing — release gate (draft, 16 Dec 2026)

**Do not submit the existing Play bundle version code 5 to production.** It embeds the normal website and does not identify the Play channel. This change is the first safety stage, not a functioning Play Billing integration and not a production approval.

## Scope of this pull request
- A Play-signed build sets the `STUDIO_PLAY_CHANNEL` flag and sends the `APANAMPlayAndroid/1` user-agent marker on every WebView page. This is a **presentation/channel signal**, not a credential or entitlement.
- All users of that build (not only reviewers) see the same no-new-purchases experience. Cashfree checkout creation and its SDK/redirects are blocked in the app. Existing memberships, account login, support, prior payment records, AI balance/usage, and old mandate cancellation remain available.
- Normal browsers and the private direct-download debug package retain their existing Cashfree checkout and fulfilment. No database migration, product purchase, backend secret, payment capture, or change to web prices is included.
- The new source must be deployed to the normal site and a **new owner-signed AAB with version code greater than 5** must be built and tested together. Do not use version code 5. The Play release candidate cannot offer new purchases until the full integration below has been verified.

## Next stage: implement Google Play one-time products
Existing business choice: manual, non-renewing access, not subscriptions/AutoPay.

Proposed product IDs for Play Console (confirm they are unused):
- `apanam_registration_15d`: one-time product, first eligible account, 15 days.
- `apanam_manual_30d`: one-time product, repeatable, 30 days.
Prices: existing Indian web amounts ₹10 and ₹100. Play product price/availability and localized prices must be configured and verified in Play Console for each launch country. Do not hard-code Indian prices in the Play checkout UI. Do not activate paid AI products yet.

1. Create the Play products and test using licensed testers. Integrate a currently supported Google Play Billing Library in the Play bundle only. Query product details and use Play's formatted prices; support cancelled, pending, purchased, disconnected and already-owned cases.
2. Integrate an origin-restricted WebView message interface for authenticated Studio users. Derive an opaque account ID on the trusted backend, bind it to each purchase, and never expose service account credentials or a client-granted entitlement.
3. Implement a separate Supabase Edge Function and private purchase ledger. Verify package, product, purchase state, account binding and token with Google Play Developer API. Use a single atomic service-only transaction and a unique purchase token; prevent repeat introductory grants across **both** providers. Test account switch, retry, token replay and concurrent checkouts. Record the grant before acknowledging/consuming via backend. Retry processing and reconcile refunded/voided purchases, using Play order records and real-time developer notifications. Do not modify or overwrite Cashfree order IDs or existing grants.
4. Inspect the *deployed* database schema and permission policies before designing a migration. Reconcile Google grants independently of Cashfree; do not subtract from a combined membership expiration without a provider-aware ledger. Verify restore and account deletion/retention workflows. No service credentials in Git.
5. Configure Play Developer API access for the owner-controlled backend with least-privilege permissions in a private configuration. Keep `new purchases unavailable` (fail closed) until verified end-to-end, including refunds. Brand and Data Safety must match the actual release, including AI not currently enabled.

## Acceptance before release
- Existing Cashfree browser payments still pass their regression and live non-purchasing check.
- New Play bundle: no Cashfree create or SDK requests; no route to external payment.
- Test device: fresh account, existing account, login/password recovery, gallery picker, poster/video edit, supported export, share, backup, deletion request, no accidental debit.
- Once Play billing is implemented: successful licensed test purchases for both products, pending/cancelled/error, duplicate/replayed token handling, restore/reinstall, account switching, refund/void, and correct entitlement expiry.
- Submit the release for review only after all tests and current Console declarations have been checked. Actual first publication with managed publishing off can go live automatically after approval.

Official references:
- https://support.google.com/googleplay/android-developer/answer/9858738
- https://developer.android.com/google/play/billing/lifecycle/one-time
- https://developer.android.com/google/play/billing/security
