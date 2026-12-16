# Play Billing integration — pending setup

This branch is **not ready to merge or release**.

## Confirmed code changes
- Native WebView app marker `APANAMPlayApp/1`.
- Web membership page hides Cashfree checkout and legacy AutoPay controls in recognized app WebViews.
- Android build declares Google Play Billing 8.0.0.

## Remaining mandatory work
1. Confirm the **production application ID** in Play Console. `in.apanam.studio.test2` is a test-only package and is not the release identifier.
2. Create the paid digital product(s) in Play Console. The existing website's ₹10/15-day registration and ₹100/30-day manual access are **not automatically recurring subscriptions**. Decide whether to use one-time products or a Play subscription with explicit renewal/cancellation terms, and configure the corresponding Play Console IDs and prices.
3. Implement BillingClient connection, product lookup, purchase flow, restore/pending purchases, and acknowledgement/consumption as appropriate. The dependency alone does **not** enable checkout.
4. Implement authenticated server-side purchase-token validation using the Google Play Developer API; deduplicate tokens and grant membership **only after server validation**, never based on JavaScript or a client callback.
5. Prevent app-origin purchases from reaching Cashfree APIs on the backend, and audit every app payment route (membership, AI credits, support links, other pages). The current web guard is only a UI mitigation and is not a payment security boundary.
6. Build a signed AAB with the correct production package, test on an internal Play track with license testers, and test cancellation, refunds, restore, pending purchases, and WebView links.
7. Confirm privacy/Data Safety disclosures, entitlement handling and Google Play Payments policy before release.

Do not merge this PR, claim Billing is active, or remove website Cashfree based solely on the changes above.
