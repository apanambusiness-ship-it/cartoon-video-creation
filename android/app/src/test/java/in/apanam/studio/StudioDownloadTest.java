package in.apanam.studio;

import android.app.Activity;
import android.content.Intent;
import android.os.Looper;
import android.webkit.ValueCallback;
import android.webkit.WebView;
import org.json.JSONObject;
import org.robolectric.Robolectric;
import java.io.File;
import java.nio.file.Files;
import java.util.concurrent.TimeUnit;
import static org.robolectric.Shadows.shadowOf;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 34)
public class StudioDownloadTest {
    private static final String ROOT = "https://apanambusiness-ship-it.github.io/cartoon-video-creation/";
    private static final String ID = "12345678-1234-4321-abcd-123456789abc";
    private static final String BLOB = "blob:https://apanambusiness-ship-it.github.io/" + ID;
    @Test public void onlyStudioPagesAndSameOriginBlobAccepted() {
        assertTrue(StudioDownload.allowed(ROOT, ROOT + "cartoon-video.html?test=1", BLOB));
        assertTrue(StudioDownload.allowed(ROOT, ROOT, BLOB));
        assertFalse(StudioDownload.allowed(ROOT, null, BLOB));
        assertFalse(StudioDownload.allowed(ROOT, "https://apanambusiness-ship-it.github.io/another-project/", BLOB));
        assertFalse(StudioDownload.allowed(ROOT, ROOT + "../other/", BLOB));
        assertFalse(StudioDownload.allowed(ROOT, ROOT + "%2e%2e/other/", BLOB));
        assertFalse(StudioDownload.allowed(ROOT, ROOT + "other/%2e%2e/", BLOB));
        assertFalse(StudioDownload.allowed(ROOT, ROOT, "blob:https://example.com/" + ID));
        assertFalse(StudioDownload.allowed(ROOT, ROOT, "blob:https://apanambusiness-ship-it.github.io.evil.test/" + ID));
        assertFalse(StudioDownload.allowed(ROOT, ROOT, "blob:https://apanambusiness-ship-it.github.io:444/" + ID));
        assertFalse(StudioDownload.allowed(ROOT, ROOT, "blob:https://evil@apanambusiness-ship-it.github.io/" + ID));
        assertFalse(StudioDownload.allowed(ROOT, ROOT, BLOB + "?x=1"));
        assertFalse(StudioDownload.allowed(ROOT, ROOT, "https://apanambusiness-ship-it.github.io/" + ID));
        assertFalse(StudioDownload.allowed(ROOT, ROOT, "data:text/plain,abc"));
        assertFalse(StudioDownload.allowed(ROOT, ROOT, "file:///data/private"));
        assertFalse(StudioDownload.allowed(ROOT, "http://apanambusiness-ship-it.github.io/cartoon-video-creation/", BLOB));
    }
    @Test public void supportedTypesAndSafeFileNames() {
        assertEquals("mp4", StudioDownload.extension("video/mp4; codecs=vp9,opus"));
        assertEquals("webm", StudioDownload.extension("video/webm"));
        assertEquals("json", StudioDownload.extension("application/json;charset=utf-8"));
        assertNull(StudioDownload.extension("application/octet-stream"));
        assertNull(StudioDownload.extension("text/html"));
        assertNull(StudioDownload.extension("application/vnd.android.package-archive"));
        assertEquals("कहानी.mp4", StudioDownload.safeName("कहानी.exe", "video/mp4"));
        String safe = StudioDownload.safeName("../test\\bad.html", "video/webm");
        assertTrue(safe.endsWith(".webm")); assertFalse(safe.contains("/")); assertFalse(safe.contains("\\"));
        assertEquals("APANAM-download.json", StudioDownload.safeName(null, "application/json"));
    }
    @Test public void limitedFileSizeAndExactChunks() {
        assertFalse(StudioDownload.validSize(0)); assertFalse(StudioDownload.validSize(-1));
        assertTrue(StudioDownload.validSize(StudioDownload.MAX_BYTES));
        assertFalse(StudioDownload.validSize(StudioDownload.MAX_BYTES + 1));
        assertArrayEquals(new byte[] {1, 2, 3}, StudioDownload.decodeChunk("AQID", 3));
        assertArrayEquals(new byte[] {1}, StudioDownload.decodeChunk("AQ==", 1));
        assertThrows(IllegalArgumentException.class, () -> StudioDownload.decodeChunk("AQ==", 2));
        assertThrows(IllegalArgumentException.class, () -> StudioDownload.decodeChunk("AQID", 1));
        assertThrows(IllegalArgumentException.class, () -> StudioDownload.decodeChunk("", 0));
    }
    @Test public void usesAndroidSavePickerNotBroadStoragePermission() {
        Intent i = StudioDownload.saveIntent("APANAM-video.webm", "video/webm");
        assertEquals(Intent.ACTION_CREATE_DOCUMENT, i.getAction());
        assertTrue(i.hasCategory(Intent.CATEGORY_OPENABLE));
        assertEquals("video/webm", i.getType());
        assertEquals("APANAM-video.webm", i.getStringExtra(Intent.EXTRA_TITLE));
        assertNull(i.getData());
    }
    // Simulate WebView's asynchronous JS replies; this is not an actual WebView/device test.
    @Test public void stagedBlobOpensSavePickerAndCancellationCleansCache() throws Exception {
        Activity a = Robolectric.buildActivity(Activity.class).setup().get();
        WebView view = new WebView(a) {
            boolean read;
            @Override public String getUrl() { return BuildConfig.STUDIO_URL; }
            @Override public void evaluateJavascript(String script, ValueCallback<String> callback) {
                if (script.contains("readAsDataURL")) read = true;
                if (callback == null) return;
                String value = "true";
                if (script.contains("return JSON.stringify")) value = JSONObject.quote(read
                    ? "{\"phase\":\"chunk\",\"data\":\"AQID\"}"
                    : "{\"phase\":\"ready\",\"size\":3,\"mime\":\"video/webm\"}");
                callback.onReceiveValue(value);
            }
        };
        StudioDownload d = new StudioDownload(a, view);
        try {
            d.start(BLOB, "attachment; filename=APANAM-test.webm", "video/webm", 3);
            shadowOf(Looper.getMainLooper()).idleFor(1, TimeUnit.SECONDS);
            org.robolectric.shadows.ShadowActivity.IntentForResult request = shadowOf(a).getNextStartedActivityForResult();
            assertNotNull(request);
            assertEquals(StudioDownload.SAVE_FILE, request.requestCode);
            assertEquals(Intent.ACTION_CREATE_DOCUMENT, request.intent.getAction());
            File[] staged = a.getCacheDir().listFiles((dir, name) -> name.startsWith("apanam-download-"));
            assertNotNull(staged); assertEquals(1, staged.length);
            assertArrayEquals(new byte[]{1,2,3}, Files.readAllBytes(staged[0].toPath()));
            d.result(Activity.RESULT_CANCELED, null);
            assertFalse(staged[0].exists());
        } finally { d.destroy(); view.destroy(); }
    }

}
