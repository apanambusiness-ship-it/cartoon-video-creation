package in.apanam.studio;
public final class PlayPaymentPolicyCheck {
    static void check(boolean yes, String msg) { if (!yes) throw new AssertionError(msg); }
    public static void main(String[] args) {
        String root="https://apanambusiness-ship-it.github.io/cartoon-video-creation/";
        check("membership.html".equals(PlayPaymentPolicy.bundledAsset(root+"membership.html?x=1")), "membership snapshot");
        check("ai-balance-ui.js".equals(PlayPaymentPolicy.bundledAsset(root+"ai-balance-ui.js?v=3")), "AI snapshot");
        check(PlayPaymentPolicy.bundledAsset("https://evil.invalid/cartoon-video-creation/membership.html")==null, "foreign asset");
        check(PlayPaymentPolicy.blockRequest("https://sdk.cashfree.com/js/v3/cashfree.js"), "provider SDK");
        check(PlayPaymentPolicy.blockRequest("https://jruxafztuvenabqlzefz.supabase.co/functions/v1/studio-payments?action=create"), "membership checkout");
        check(PlayPaymentPolicy.blockRequest("https://jruxafztuvenabqlzefz.supabase.co/functions/v1/studio-ai-payments?action=create"), "AI checkout");
        check(PlayPaymentPolicy.blockRequest("https://jruxafztuvenabqlzefz.supabase.co/functions/v1/studio-subscriptions?action=create"), "autopay");
        check(PlayPaymentPolicy.blockRequest("upi://pay?pa=x"), "UPI deep link");
        check(!PlayPaymentPolicy.blockRequest("https://jruxafztuvenabqlzefz.supabase.co/functions/v1/studio-play-verify"), "Play verification stays available");
        check(!PlayPaymentPolicy.blockRequest("https://jruxafztuvenabqlzefz.supabase.co/auth/v1/user"), "auth stays available");
        check(PlayPaymentPolicy.allowMainNavigation(root+"membership.html"), "own website remains navigable");
        check(!PlayPaymentPolicy.allowMainNavigation("https://sdk.cashfree.com/"), "off-site checkout blocked");
        check(!PlayPaymentPolicy.allowMainNavigation("https://unknown.example/checkout"), "unknown off-site navigation blocked");
        System.out.println("13 Play payment policy assertions passed.");
    }
}
