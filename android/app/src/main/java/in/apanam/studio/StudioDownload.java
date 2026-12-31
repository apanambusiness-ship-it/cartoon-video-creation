package in.apanam.studio;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.util.Base64;
import android.webkit.URLUtil;
import android.webkit.WebView;
import android.widget.Toast;
import org.json.JSONObject;
import org.json.JSONTokener;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.net.URI;
import java.util.Locale;
import java.util.UUID;

/** User-visible, same-site blob downloads through Android's Storage Access Framework.
 * No JS interface, permission, internet download or automatic sharing. */
final class StudioDownload {
    static final int SAVE_FILE = 4102;
    static final long MAX_BYTES = 128L * 1024 * 1024;
    private static final int CHUNK_BYTES = 128 * 1024;
    private static final long TIMEOUT_MS = 180000;
    private static final String SLOT = "__apanamNativeDownloadV1";
    private final Activity activity;
    private final WebView view;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private Transfer active;

    StudioDownload(Activity activity, WebView view) {
        this.activity = activity; this.view = view;
        // Recover private cache files left by a process kill. Recent transfers are left alone.
        File[] abandoned = activity.getCacheDir().listFiles((dir, name) -> name.startsWith("apanam-download-") && name.endsWith(".tmp"));
        if (abandoned != null) for (File file : abandoned) {
            if (System.currentTimeMillis() - file.lastModified() > 60L * 60 * 1000) file.delete();
        }
    }

    private static boolean sameOrigin(URI a, URI b) {
        return "https".equalsIgnoreCase(a.getScheme()) && "https".equalsIgnoreCase(b.getScheme())
            && a.getHost() != null && a.getHost().equalsIgnoreCase(b.getHost())
            && (a.getPort() == -1 ? 443 : a.getPort()) == (b.getPort() == -1 ? 443 : b.getPort())
            && a.getUserInfo() == null && b.getUserInfo() == null;
    }
    static boolean allowed(String root, String page, String blob) {
        try {
            URI studio = new URI(root), current = new URI(page);
            if (!sameOrigin(studio, current) || studio.getPath() == null || !studio.getPath().endsWith("/")) return false;
            String path = current.getPath();
            if (path == null || !path.startsWith(studio.getPath()) || path.contains("\\") || path.contains("%")
                || !new URI(null, null, path, null).normalize().getPath().equals(path)) return false;
            if (blob == null || !blob.startsWith("blob:")) return false;
            URI source = new URI(blob.substring(5));
            return sameOrigin(studio, source) && source.getQuery() == null && source.getFragment() == null
                && source.getPath() != null && source.getPath().matches("/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}");
        } catch (Exception ignored) { return false; }
    }
    static String extension(String mime) {
        if (mime == null) return null;
        switch (mime.split(";", 2)[0].trim().toLowerCase(Locale.ROOT)) {
            case "video/webm": return "webm";
            case "video/mp4": return "mp4";
            case "audio/webm": return "webm";
            case "audio/wav": case "audio/x-wav": return "wav";
            case "audio/mpeg": return "mp3";
            case "audio/ogg": return "ogg";
            case "audio/mp4": return "m4a";
            case "image/png": return "png";
            case "image/jpeg": return "jpg";
            case "image/webp": return "webp";
            case "application/json": return "json";
            case "application/x-subrip": return "srt";
            case "text/plain": return "txt";
            case "application/pdf": return "pdf";
            default: return null;
        }
    }
    static String safeName(String guessed, String mime) {
        String ext = extension(mime);
        if (ext == null) throw new IllegalArgumentException("unsupported type");
        String base = guessed == null ? "" : guessed.replaceAll("[\\/\\\\]", "-");
        int dot = base.lastIndexOf('.');
        if (dot > 0) base = base.substring(0, dot);
        base = base.replaceAll("[^\\p{L}\\p{M}\\p{N} _-]", "-").trim();
        if (base.isEmpty() || base.equalsIgnoreCase("downloadfile")) base = "APANAM-download";
        if (base.length() > 80) base = base.substring(0, 80);
        return base + "." + ext;
    }
    static boolean validSize(long size) { return size > 0 && size <= MAX_BYTES; }
    static byte[] decodeChunk(String encoded, int expected) {
        if (expected <= 0 || expected > CHUNK_BYTES || encoded == null || encoded.length() != ((expected + 2) / 3) * 4)
            throw new IllegalArgumentException("invalid chunk size");
        byte[] bytes = Base64.decode(encoded, Base64.DEFAULT);
        if (bytes.length != expected) throw new IllegalArgumentException("invalid decoded size");
        return bytes;
    }
    static Intent saveIntent(String name, String mime) {
        return new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
            .setType(mime).putExtra(Intent.EXTRA_TITLE, name);
    }

    private static final class Transfer {
        final String page, blob, token = UUID.randomUUID().toString(), disposition;
        final long deadline = SystemClock.elapsedRealtime() + TIMEOUT_MS;
        File temp;
        FileOutputStream staging;
        long length, offset;
        String mime, name;
        boolean picker, copying;
        volatile boolean cancelled;
        Transfer(String page, String blob, String disposition) { this.page = page; this.blob = blob; this.disposition = disposition; }
    }
    private void say(String message) { if (!activity.isFinishing() && !activity.isDestroyed()) Toast.makeText(activity, message, Toast.LENGTH_LONG).show(); }
    private boolean current(Transfer t) { return active == t && !t.cancelled && !activity.isFinishing() && !activity.isDestroyed(); }
    private boolean stillOnPage(Transfer t) { return current(t) && t.page.equals(view.getUrl()) && allowed(BuildConfig.STUDIO_URL, t.page, t.blob); }
    private String guard(Transfer t, String body) {
        return "(()=>{if(location.href!==" + JSONObject.quote(t.page) + ")return null;" + body + "})()";
    }
    private String find(Transfer t) {
        return "const s=window." + SLOT + ";if(!s||s.token!==" + JSONObject.quote(t.token) + ")return null;";
    }
    private void evaluate(Transfer t, String body, android.webkit.ValueCallback<String> callback) {
        if (!stillOnPage(t) || SystemClock.elapsedRealtime() > t.deadline) { fail(t); return; }
        try { view.evaluateJavascript(guard(t, body), result -> { if (!current(t)) return; if (!stillOnPage(t)) { fail(t); return; } callback.onReceiveValue(result); }); }
        catch (RuntimeException error) { fail(t); }
    }
    private static JSONObject response(String result) throws Exception {
        Object decoded = new JSONTokener(result).nextValue();
        return new JSONObject((String) decoded);
    }
    void start(String url, String disposition, String mime, long reportedLength) {
        if (active != null) { say("एक फ़ाइल पहले से तैयार हो रही है। उसके बाद फिर डाउनलोड करें।"); return; }
        String page = view.getUrl();
        if (!allowed(BuildConfig.STUDIO_URL, page, url)) { say("यह डाउनलोड Android ऐप में उपलब्ध नहीं है। Studio की तैयार फ़ाइल ही डाउनलोड करें।"); return; }
        if (reportedLength > MAX_BYTES) { say("128 MB से बड़ी फ़ाइल अभी ऐप में सेव नहीं की जा सकती।"); return; }
        Transfer t = new Transfer(page, url, disposition); active = t;
        say("फ़ाइल तैयार हो रही है। Studio पेज खुला रखें।");
        evaluate(t, "const s={token:" + JSONObject.quote(t.token) + ",phase:'loading'};window." + SLOT + "=s;"
            + "fetch(" + JSONObject.quote(url) + ").then(r=>{if(!r.ok)throw Error();return r.blob()}).then(b=>{"
            + "if(!b.size||b.size>" + MAX_BYTES + "){s.phase='error';return} s.blob=b;s.phase='ready'}).catch(()=>s.phase='error');return true;",
            unused -> poll(t));
        // A missing WebView callback must not leave the app stuck forever.
        handler.postDelayed(() -> { if (current(t) && !t.picker && !t.copying) fail(t); }, TIMEOUT_MS);
    }
    private void poll(Transfer t) {
        handler.postDelayed(() -> {
            if (!current(t)) return;
            evaluate(t, find(t) + "return JSON.stringify({phase:s.phase,size:s.blob?s.blob.size:0,mime:s.blob?s.blob.type:'',data:s.data||''});", raw -> {
                try {
                    JSONObject state = response(raw);
                    switch (state.getString("phase")) {
                        case "loading": case "reading": poll(t); break;
                        case "ready":
                            if (t.temp != null) throw new IllegalStateException();
                            t.length = state.getLong("size"); t.mime = state.getString("mime").split(";", 2)[0].trim().toLowerCase(Locale.ROOT);
                            if (!validSize(t.length) || extension(t.mime) == null) throw new IllegalArgumentException();
                            t.name = safeName(URLUtil.guessFileName(t.blob, t.disposition, t.mime), t.mime);
                            t.temp = File.createTempFile("apanam-download-", ".tmp", activity.getCacheDir());
                            t.staging = new FileOutputStream(t.temp);
                            readChunk(t); break;
                        case "chunk":
                            String encoded = state.getString("data");
                            int expected = (int) Math.min(CHUNK_BYTES, t.length - t.offset);
                            byte[] bytes = decodeChunk(encoded, expected);
                            t.staging.write(bytes); t.offset += bytes.length;
                            if (t.offset == t.length) { t.staging.close(); t.staging = null; askDestination(t); }
                            else readChunk(t);
                            break;
                        default: fail(t);
                    }
                } catch (Exception error) { fail(t); }
            });
        }, 25);
    }
    private void readChunk(Transfer t) {
        long end = Math.min(t.offset + CHUNK_BYTES, t.length);
        evaluate(t, find(t) + "s.phase='reading';s.data='';const r=new FileReader();r.onload=()=>{s.data=String(r.result).split(',')[1]||'';s.phase='chunk'};"
            + "r.onerror=()=>s.phase='error';r.readAsDataURL(s.blob.slice(" + t.offset + "," + end + "));return true;", unused -> poll(t));
    }
    private void clearPage(Transfer t) {
        if (t.page.equals(view.getUrl()) && allowed(BuildConfig.STUDIO_URL, t.page, t.blob)) {
            try { view.evaluateJavascript(guard(t, find(t) + "delete window." + SLOT + ";return true;"), null); }
            catch (RuntimeException ignored) { }
        }
    }
    private void askDestination(Transfer t) {
        clearPage(t);
        t.picker = true;
        try { activity.startActivityForResult(saveIntent(t.name, t.mime), SAVE_FILE); }
        catch (ActivityNotFoundException | SecurityException error) { fail(t); }
    }
    void result(int resultCode, Intent data) {
        Transfer t = active;
        if (t == null) { if (resultCode == Activity.RESULT_OK) say("फ़ाइल सेव करने की प्रक्रिया रुक गई। Studio में दोबारा डाउनलोड करें।"); return; }
        if (!t.picker || t.copying) return;
        Uri destination = data == null ? null : data.getData();
        if (resultCode != Activity.RESULT_OK || destination == null || !"content".equals(destination.getScheme())) {
            finish(t); say("डाउनलोड रद्द हुआ। तैयार प्रोजेक्ट सुरक्षित है।"); return;
        }
        t.copying = true;
        // Slow document providers must not block the WebView/UI thread.
        new Thread(() -> {
            boolean ok = false;
            try (FileInputStream input = new FileInputStream(t.temp);
                 OutputStream output = activity.getContentResolver().openOutputStream(destination, "w")) {
                if (output == null) throw new IllegalStateException();
                byte[] buffer = new byte[CHUNK_BYTES]; long count = 0; int n;
                while (!t.cancelled && (n = input.read(buffer)) != -1) { output.write(buffer, 0, n); count += n; }
                output.flush(); ok = !t.cancelled && count == t.length;
            } catch (Exception ignored) { ok = false; }
            final boolean saved = ok;
            handler.post(() -> { if (current(t)) { finish(t); say(saved ? "फ़ाइल सेव हुई। Files ऐप में खोलें या शेयर करें।" : "फ़ाइल पूरी सेव नहीं हुई। चुनी जगह की फ़ाइल जाँचें और दोबारा कोशिश करें।"); } else cleanup(t); });
        }, "apanam-save-file").start();
    }
    private void fail(Transfer t) { if (!current(t)) return; finish(t); say("फ़ाइल तैयार या सेव नहीं हो सकी। Studio में वापस आकर फिर डाउनलोड करें। अधिकतम 128 MB।"); }
    private void finish(Transfer t) { if (active != t) return; active = null; t.cancelled = true; clearPage(t); cleanup(t); }
    private static void cleanup(Transfer t) {
        try { if (t.staging != null) t.staging.close(); } catch (Exception ignored) { }
        if (t.temp != null) t.temp.delete();
    }
    void destroy() { Transfer t = active; if (t != null) finish(t); handler.removeCallbacksAndMessages(null); }
}
