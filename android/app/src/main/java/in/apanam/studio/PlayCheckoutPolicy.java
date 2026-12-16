package in.apanam.studio;

import android.net.Uri;
import java.util.Locale;

/** Temporary, uniform safety gate for all Play builds, until Play Billing is implemented.
 * This does not authenticate a client or replace the backend purchase verification. */
final class PlayCheckoutPolicy {
    private static final String MARKER = "APANAMPlayAndroid/1";
    private PlayCheckoutPolicy() {}

    static String playUserAgent(String original) {
        String value = original == null ? "" : original.trim();
        for (String part : value.split("\\s+")) {
            if (MARKER.equals(part)) return value;
        }
        return value.isEmpty() ? MARKER : value + " " + MARKER;
    }

    static boolean block(Uri uri) {
        if (uri == null) return false;
        String scheme = uri.getScheme();
        if (scheme != null) {
            scheme = scheme.toLowerCase(Locale.ROOT);
            if ("upi".equals(scheme) || "intent".equals(scheme)) return true;
        }
        String host = uri.getHost();
        if (host != null) {
            host = host.toLowerCase(Locale.ROOT);
            while (host.endsWith(".")) host = host.substring(0, host.length()-1);
            if (host.equals("cashfree.com") || host.endsWith(".cashfree.com")
                    || host.equals("cashfree.in") || host.endsWith(".cashfree.in")) return true;
        }
        String path = uri.getPath();
        if (path == null || !uri.isHierarchical()) return false;
        if (path.equals("/functions/v1/studio-payments")
                || path.equals("/functions/v1/studio-ai-payments")
                || path.equals("/functions/v1/studio-subscriptions")) {
            return uri.getQueryParameters("action").stream().anyMatch("create"::equalsIgnoreCase);
        }
        return false;
    }
}
