# APANAM AI Studio — Play Billing release gate

Status: **NOT READY FOR PAID RELEASE**. This branch contains subscription product discovery and Play-WebView Cashfree suppression only. It does **not** implement purchase checkout, server verification, acknowledgement, or entitlements.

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
- No verified Play purchase-token backend or entitlement integration.
- No successful Android build/test in this work session.
- `android/app/build.gradle` defaults to test package `in.apanam.studio.test2`; release builds require the explicit owner-signed `STUDIO_PLAY_BUILD` environment and correct package ID.
- Website checkout guards are defense in depth only. They do not replace policy review or server enforcement.

Do not merge this branch or submit an AAB as a functioning paid subscription release until the release gate is completed.
