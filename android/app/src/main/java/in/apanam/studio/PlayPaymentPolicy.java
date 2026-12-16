package in.apanam.studio;
import java.net.URI;
import java.util.Locale;

/** App-only payment boundary. Keep provider checkout disabled until Play verification is ready. */
final class PlayPaymentPolicy {
    private static final String HOST = "apanambusiness-ship-it.github.io";
    private static final String ROOT = "/cartoon-video-creation/";
    private static final String[] ASSETS = {"membership.html","studio-cloud.js","studio-payments-ui.js","studio-subscriptions-ui.js","ai-balance-ui.js"};
    private static URI parse(String url) {
        try { return new URI(url); } catch (Exception e) { return null; }
    }
    private static String lower(String s) { return s == null ? "" : s.toLowerCase(Locale.ROOT); }
    private static boolean site(URI uri) {
        return uri != null && "https".equalsIgnoreCase(uri.getScheme()) && HOST.equalsIgnoreCase(uri.getHost())
            && uri.getUserInfo() == null && (uri.getPort() == -1 || uri.getPort() == 443);
    }
    static String bundledAsset(String url) {
        URI uri = parse(url);
        if (!site(uri)) return null;
        for (String name : ASSETS) if ((ROOT + name).equals(uri.getPath())) return name;
        return null;
    }
    static boolean blockRequest(String url) {
        URI uri = parse(url);
        if (uri == null) return true;
        String scheme = lower(uri.getScheme());
        String host = lower(uri.getHost());
        String path = lower(uri.getPath());
        if ("upi".equals(scheme) || "intent".equals(scheme)) return true;
        if (host.equals("cashfree.com") || host.endsWith(".cashfree.com") || host.equals("cashfreepayments.com") || host.endsWith(".cashfreepayments.com")) return true;
        for (String endpoint : new String[]{"studio-payments","studio-ai-payments","studio-subscriptions"}) {
            if (path.equals("/functions/v1/" + endpoint) || path.startsWith("/functions/v1/" + endpoint + "/")) return true;
        }
        return false;
    }
    static boolean allowMainNavigation(String url) {
        URI uri = parse(url);
        return site(uri) && uri.getPath() != null && uri.getPath().startsWith(ROOT) && !blockRequest(url);
    }
}
