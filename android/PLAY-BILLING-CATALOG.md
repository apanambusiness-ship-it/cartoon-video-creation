# APANAM AI Studio — Play Billing catalog and verification staging

Status: draft implementation, not live. App package: `in.apanam.studio`.
Do not publish version 5; the checkout isolation gate remains in control.
Do not deploy a payment endpoint or enable a purchase button from this work alone.

## Console setup (owner must verify before activation)
Play Console → APANAM AI Studio → Monetise with Play → Products → One-time products.
Create only if IDs do not already exist. These are manually renewed digital access passes, not recurring subscriptions.

| Field | Introductory access | Renewal access |
|---|---|---|
| Product ID | apanam_registration_15d | apanam_manual_30d |
| Name | Studio Registration – 15 days | Studio Membership – 30 days |
| Description | First eligible account: 15 days of Studio editing access. No automatic renewal. | 30 days of Studio editing access. No automatic renewal. |
| Purchase option ID | standard | standard |
| Purchase option type | Buy (not Rent) | Buy (not Rent) |
| Planned India price | INR 10 | INR 100 |

No multiple quantities, discounts, rental, preorder or recurring offers for these SKUs. Verify Play's actual permitted price range and localized prices. Until BillDesk cross-border verification succeeds, do not activate paid availability in Bangladesh/Indonesia. The owner must ensure the effective catalog values match the plan, check the applicable fees/tax and review the product before activating for test. Product IDs cannot casually be renamed; existing ID conflicts require a coordinated source change.

## Stage 2 implemented: server-only evidence verification

`supabase/functions/_shared/play-purchase-verification.ts` uses the package-specific Google Play Developer API v2 purchase endpoint and a server-generated HMAC account binding. It rejects pending/cancelled purchases, other products or purchase options, unexpected multi-quantity/discount/rental/preorder, refunded quantity, account mismatches, and test/live mixing. Processed tokens require reconciliation against an existing ledger, and token hashes are stable across retries. The API response is evidence, not a grant. It does not calculate revenue or trust client prices. The server must control environment and authenticated user; never use client-provided user ID, key, OAuth token, or environment. Do not log the purchase token, access token, or binding key. Tests are synthetic, not a Play charge.

The existing Cashfree backend and DB are untouched. A private, service-only durable purchase ledger with one atomic grant per unique token and a cross-provider introductory eligibility check is still required. Inspect the deployed Supabase schema and decide a provider-aware revocation mechanism before writing or deploying a migration. Create a Google service account with only purchase verification/fulfillment permissions, keep credentials and a stable random 32-byte-or-longer binding key in owner-controlled backend secrets; no credentials in Git. Never grant an entitlement from a test result in live data. Retrying purchases must return the same grant, not extend membership again; refunds must only affect the provider-specific grant. Do not consume/acknowledge until entitlement is durably recorded and observable. Test refund/void processing and retry recovery before launch.

Native stage 3 adds Billing Library 9.2.1, the BILLING manifest permission, and a read-only catalog probe only in the permanent Play package. No purchase, consume, or acknowledgement API is invoked. Origin-restricted login/purchase flow, displaying authorized catalog prices, secure token delivery, restore and licensed test purchase on a physical Android device are still to be implemented. The Play checkout remains disabled and public release blocked until acceptance. Do not claim payment is enabled.

Run the offline regression:
`node --experimental-strip-types tests/play-purchase-verification.cjs`

Official references:
- https://support.google.com/googleplay/android-developer/answer/16430488
- https://developers.google.com/android-publisher/api-ref/rest/v3/purchases.productsv2/getproductpurchasev2
- https://developer.android.com/google/play/billing/lifecycle/one-time

## Catalog-unlock test AAB (not a public release)

The existing uploaded artifact lacks the Billing permission. Build the new candidate with the original upload key using the repository's existing **Studio Play signed review bundle** manual workflow, selecting this draft branch and the permanent package `in.apanam.studio`. Use a version code greater than every uploaded code (6 only if 5 is still the highest), e.g. version name `1.0.1-billing-test`, and the existing Studio HTTPS start URL. Do not regenerate or share the upload key.

Review the Android build and test results first. Upload the owner-signed AAB into an **internal testing draft only**, not production, and check if One-time products becomes available. Do not roll out this draft, even to testers, until the corresponding web changes are deployed/tested and the release checklist is met. This artifact prepares the catalog only, not working checkout. The native probe records only generic connection/result codes and a fetched item count in Logcat (tag APANAMPlayCatalog), with no user/token/price logging. It performs no financial operation. Catalog products are not yet active or available for purchasing. No production or signing credential change.
