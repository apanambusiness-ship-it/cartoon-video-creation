# Play Billing integration — pending setup

This branch is **not ready to merge or release**.

## Confirmed code changes
- Native WebView app marker `APANAMPlayApp/1`.
- Web membership page hides Cashfree checkout and legacy AutoPay controls in recognized app WebViews.
- Android build declares Google Play Billing 8.0.0.

## Remaining mandatory work
1. Confirm the **production application ID** in Play Console. `in.apanam.studio.test2` is a test-only package and is not the release identifier.
2. Owner's intended Android plan: **₹100/month auto-renewing Google Play subscription** (Cashfree AutoPay was not approved). Create a Play Console subscription with monthly auto-renewing base plan, INR 100 pricing and clear cancellation terms. Suggested product ID: `apanam_premium_monthly` (verify availability). Website Cashfree remains separate. Do not confuse website's manual 30-day access with Play auto-renewal.
3. Implement BillingClient connection, product lookup, purchase flow, restore/pending purchases, and acknowledgement/consumption as appropriate. The dependency alone does **not** enable checkout.
4. Implement authenticated server-side purchase-token validation using the Google Play Developer API; deduplicate tokens and grant membership **only after server validation**, never based on JavaScript or a client callback.
5. Prevent app-origin purchases from reaching Cashfree APIs on the backend, and audit every app payment route (membership, AI credits, support links, other pages). The current web guard is only a UI mitigation and is not a payment security boundary.
6. Build a signed AAB with the correct production package, test on an internal Play track with license testers, and test cancellation, refunds, restore, pending purchases, and WebView links.
7. Confirm privacy/Data Safety disclosures, entitlement handling and Google Play Payments policy before release.

Do not merge this PR, claim Billing is active, or remove website Cashfree based solely on the changes above.
