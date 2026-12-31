package in.apanam.studio;

import android.app.Activity;
import android.app.Instrumentation;
import android.app.UiAutomation;
import android.content.Intent;
import android.os.Bundle;
import android.os.ParcelFileDescriptor;
import android.os.SystemClock;
import android.util.Base64;
import android.view.MotionEvent;
import android.view.ViewGroup;
import android.view.accessibility.AccessibilityNodeInfo;
import android.webkit.WebView;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.security.MessageDigest;
import java.util.Locale;
import java.util.concurrent.atomic.AtomicReference;

/** Debug instrumentation only: test actual WebView and Android document picker with synthetic media. */
public final class EmulatorSmoke extends Instrumentation {
    private static final String NAME = "APANAM-device-smoke.webm";
    private static final long WAIT = 60_000;
    @Override public void onCreate(Bundle args) { super.onCreate(args); start(); }
    private static byte[] bytes(InputStream input) throws Exception {
        try (InputStream in = input; ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            byte[] chunk = new byte[8192]; int n; while ((n = in.read(chunk)) != -1) out.write(chunk, 0, n); return out.toByteArray();
        }
    }
    private String shell(String command) throws Exception {
        ParcelFileDescriptor pfd = getUiAutomation().executeShellCommand(command);
        return new String(bytes(new ParcelFileDescriptor.AutoCloseInputStream(pfd)), java.nio.charset.StandardCharsets.UTF_8).trim();
    }
    private static String sha(byte[] data) throws Exception {
        StringBuilder out = new StringBuilder(); for (byte b : MessageDigest.getInstance("SHA-256").digest(data)) out.append(String.format(Locale.ROOT, "%02x", b & 255)); return out.toString();
    }
    private static AccessibilityNodeInfo search(AccessibilityNodeInfo root, String text, String type) {
        if (root == null) return null;
        CharSequence value = root.getText(), desc = root.getContentDescription(), klass = root.getClassName();
        if ((text == null || (value != null && text.equalsIgnoreCase(value.toString())) || (desc != null && text.equalsIgnoreCase(desc.toString()))) &&
            (type == null || (klass != null && type.equals(klass.toString())))) return root;
        for (int i = 0; i < root.getChildCount(); i++) { AccessibilityNodeInfo found = search(root.getChild(i), text, type); if (found != null) return found; }
        return null;
    }
    private static boolean click(AccessibilityNodeInfo node) {
        while (node != null) { if (node.isClickable() && node.performAction(AccessibilityNodeInfo.ACTION_CLICK)) return true; node = node.getParent(); } return false;
    }
    private AccessibilityNodeInfo pickerRoot() {
        AccessibilityNodeInfo root = getUiAutomation().getRootInActiveWindow();
        return root != null && root.getPackageName() != null && root.getPackageName().toString().contains("documentsui") ? root : null;
    }
    private void require(boolean condition, String message) { if (!condition) throw new AssertionError(message); }
    @Override public void onStart() {
        Bundle result = new Bundle(); Activity activity = null;
        try {
            byte[] fixture = bytes(getContext().getAssets().open("smoke.webm"));
            String expectedSha = sha(fixture);
            Intent intent = new Intent(getTargetContext(), StartActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            activity = startActivitySync(intent);
            final Activity a = activity;
            AtomicReference<WebView> ref = new AtomicReference<>();
            runOnMainSync(() -> {
                WebView web = (WebView) ((ViewGroup)a.findViewById(android.R.id.content)).getChildAt(0);
                ref.set(web); web.stopLoading();
                String data = Base64.encodeToString(fixture, Base64.NO_WRAP);
                String html = "<!doctype html><meta name='viewport' content='width=device-width,initial-scale=1'><style>body{margin:0}button{width:100%;height:90vh;font-size:24px}</style><button id='test'>Save smoke video</button><script>document.getElementById('test').onclick=()=>{const raw=atob('"+data+"');const data=Uint8Array.from(raw,c=>c.charCodeAt(0));const blob=new Blob([data],{type:'video/webm'});const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='"+NAME+"';document.body.append(a);a.click();a.remove();};</script>";
                web.loadDataWithBaseURL(BuildConfig.STUDIO_URL, html, "text/html", "UTF-8", BuildConfig.STUDIO_URL);
            });
            WebView web = ref.get(); require(web != null, "WebView not present");
            long until = SystemClock.uptimeMillis() + WAIT;
            boolean ready = false;
            while (SystemClock.uptimeMillis() < until) {
                AtomicReference<String> reply = new AtomicReference<>();
                runOnMainSync(() -> web.evaluateJavascript("!!document.getElementById('test') && document.readyState==='complete'", reply::set));
                for (int i=0;i<20 && reply.get()==null;i++) SystemClock.sleep(50);
                if ("true".equals(reply.get())) { ready=true; break; }
                SystemClock.sleep(150);
            }
            require(ready, "Synthetic page did not load");
            int[] location = new int[2]; int[] size = new int[2];
            runOnMainSync(() -> { web.getLocationOnScreen(location); size[0]=web.getWidth();size[1]=web.getHeight(); });
            float x = location[0]+size[0]/2f, y=location[1]+size[1]/3f; long down=SystemClock.uptimeMillis();
            MotionEvent d=MotionEvent.obtain(down,down,MotionEvent.ACTION_DOWN,x,y,0); sendPointerSync(d); d.recycle();
            MotionEvent u=MotionEvent.obtain(down,SystemClock.uptimeMillis(),MotionEvent.ACTION_UP,x,y,0); sendPointerSync(u); u.recycle();
            until=SystemClock.uptimeMillis()+WAIT; AccessibilityNodeInfo root=null;
            while(SystemClock.uptimeMillis()<until && (root=pickerRoot())==null) SystemClock.sleep(250);
            require(root!=null,"Android document picker did not open after actual WebView blob click");
            // Use the system picker and set a deterministic name; this is synthetic test media only.
            boolean named=false, saved=false; until=SystemClock.uptimeMillis()+WAIT;
            while(SystemClock.uptimeMillis()<until) {
                root=pickerRoot(); if(root==null){SystemClock.sleep(250);continue;}
                AccessibilityNodeInfo edit=search(root,null,"android.widget.EditText");
                if(!named&&edit!=null){Bundle arg=new Bundle();arg.putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE,NAME);named=edit.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT,arg);}
                AccessibilityNodeInfo save=search(root,"Save",null);
                if(named&&save!=null&&save.isEnabled()&&click(save)){saved=true;break;}
                SystemClock.sleep(250);
            }
            require(saved,"Could not confirm Android Save picker");
            until=SystemClock.uptimeMillis()+WAIT; String actual=""; boolean found=false;
            while(SystemClock.uptimeMillis()<until){
                // UiAutomation uses Runtime.exec(command), not a shell; no pipe, redirection or quotes.
                // Fresh emulator storage contains only test files, and the exact filename is synthetic.
                String paths=shell("find /storage/emulated/0/Download /storage/emulated/0/Documents -type f -name "+NAME);
                for(String path:paths.split("\\r?\\n")){
                    if(!path.matches("/storage/emulated/0/(Download|Documents)/[a-zA-Z0-9_./-]+"))continue;
                    found=true;
                    actual=shell("sha256sum "+path).split("\\s+",2)[0];
                    if(expectedSha.equals(actual)) break;
                }
                if(expectedSha.equals(actual))break;
                SystemClock.sleep(500);
            }
            require(expectedSha.equals(actual),"Saved file missing or SHA-256 mismatch; found="+found+"; expected="+expectedSha+"; actual="+actual);
            result.putString("status","PASS");result.putString("detail","Real emulator WebView blob, Android document picker, byte-identical WebM save");
            finish(Activity.RESULT_OK,result);
        } catch(Throwable error){result.putString("status","FAIL");result.putString("detail",error.toString());finish(Activity.RESULT_CANCELED,result);}
    }
}
