# APANAM AI Studio — Play Billing release gate

Status: **SIGNED TEST BUILD AVAILABLE — NOT READY FOR PAID RELEASE**. Version 7 built successfully on 2026-12-16 (workflow run 49824632798, commit 914119c1fce0d6c626c44b946010968af37e5adb). AAB signature and original upload certificate were verified in CI. Native product discovery, a gated launch method, authenticated token verification scaffolding and entitlement storage exist, but checkout is not wired to a user action, verification is disabled, and no end-to-end purchase has been tested.

## Product configuration
- Android package ID in Play Console: `in.apanam.studio` (from Console screenshots).
- Proposed subscription product ID: `apanam_premium_monthly`.
- Proposed base plan ID: `monthly-auto`; India monthly price: ₹100.
- These IDs must exactly match the product and base plan actually created in Play Console. Do not assume they already exist.

## Required implementation before accepting money
1. Use Google Play Billing Library to query subscription product details and selected offer token; handle unavailable offers, pending purchases, cancellation, and reconnect.
2. Initiate purchase only from a deliberate user action. Do not enable checkout while backend verification is unavailable.
3. Authenticated server endpoint receives purchase token and the current user identity; never trust user-supplied price or subscription status.
4. Server uses Google Play Developer API with properly scoped service credentials to verify the purchase token and product/package, and stores unique token ownership and expiry. Handle renewal, cancellation, refunds, account hold and grace periods.
5. Acknowledge eligible purchases after verification within Google's required window. Handle already-owned purchases and restore on reinstall/login.
6. Premium entitlement must be granted and revoked by server records, not by JavaScript or Android local storage.
7. Test with Play license testers and an internal testing release: successful purchase, decline, pending, restore, renewal, cancellation, refund, and expiry. Verify no Cashfree SDK/checkout launches inside Play app.
8. Produce a **new** signed AAB with production application ID `in.apanam.studio`, versionCode greater than the currently uploaded version 6, and the owner's existing upload signing key. Never commit keystores, passwords, Google service credentials or purchase tokens.

## Current blockers
- No verified production subscription product/base plan.
- Verification endpoint exists but billing remains disabled; Google Play service account credentials, account binding, and renewal/refund lifecycle processing are not verified.
- Version 7 signed Android build succeeded; no device or Play purchase test has been completed. Artifact `APANAM-Play-Closed-Test-v7-AAB` is available in run 49824632798.
- `android/app/build.gradle` defaults to test package `in.apanam.studio.test2`; release builds require the explicit owner-signed `STUDIO_PLAY_BUILD` environment and correct package ID.
- Version 7 opens the existing production GitHub Pages site, whose default-branch payment scripts do not contain the new Play marker guards. Do not distribute this AAB as a payment-safe Play release until the application uses a tested guarded site or the app independently blocks all external payment entry points. The test-branch website guards alone cannot protect the live WebView. Do not merge production without owner authorization.

Do not merge this branch or submit an AAB as a functioning paid subscription release until the release gate is completed.
