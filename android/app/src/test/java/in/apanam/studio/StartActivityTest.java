package in.apanam.studio;

import android.app.Activity;
import android.content.Intent;
import android.content.ClipData;
import android.net.Uri;
import android.webkit.WebChromeClient;
import android.webkit.WebView;
import android.widget.Button;
import android.view.ViewGroup;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;
import java.util.ArrayList;
import java.util.List;
import static org.junit.Assert.*;
import static org.robolectric.Shadows.shadowOf;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 34)
public class StartActivityTest {
 private WebChromeClient.FileChooserParams picker() {
  return new WebChromeClient.FileChooserParams() {
   public int getMode() { return MODE_OPEN; }
   public String[] getAcceptTypes() { return new String[]{"image/*"}; }
   public boolean isCaptureEnabled() { return false; }
   public CharSequence getTitle() { return "Photo"; }
   public String getFilenameHint() { return null; }
   public Intent createIntent() { return new Intent(Intent.ACTION_GET_CONTENT).setType("image/*"); }
  };
 }
 @Test public void opensAndroidPickerAndDeliversImage() {
  StartActivity a = Robolectric.buildActivity(StartActivity.class).setup().get();
  List<Uri[]> results = new ArrayList<>();
  assertTrue(a.chooseFiles(results::add, picker()));
  Intent intent = shadowOf(a).getNextStartedActivityForResult().intent;
  assertEquals(Intent.ACTION_GET_CONTENT, intent.getAction());
  assertEquals("image/*", intent.getType());
  assertTrue(intent.hasCategory(Intent.CATEGORY_OPENABLE));
  Uri photo = Uri.parse("content://media/external/images/media/42");
  a.onActivityResult(StartActivity.PICK_FILE, Activity.RESULT_OK, new Intent().setData(photo));
  assertEquals(1, results.size());
  assertArrayEquals(new Uri[]{photo}, results.get(0));
  a.onActivityResult(StartActivity.PICK_FILE, Activity.RESULT_OK, new Intent().setData(photo));
  assertEquals(1, results.size());
 }
 @Test public void cancelAndReopenDoNotLeaveAnUnresolvedCallback() {
  StartActivity a = Robolectric.buildActivity(StartActivity.class).setup().get();
  List<Uri[]> first = new ArrayList<>(), second = new ArrayList<>();
  a.chooseFiles(first::add, picker());
  a.chooseFiles(second::add, picker());
  assertEquals(1, first.size()); assertNull(first.get(0));
  a.onActivityResult(StartActivity.PICK_FILE, Activity.RESULT_CANCELED, null);
  assertEquals(1, second.size()); assertNull(second.get(0));
 }
 @Test public void activityDestructionCancelsThePendingPicker() {
  org.robolectric.android.controller.ActivityController<StartActivity> controller = Robolectric.buildActivity(StartActivity.class).setup();
  List<Uri[]> results = new ArrayList<>();
  controller.get().chooseFiles(results::add, picker());
  controller.pause().stop().destroy();
  assertEquals(1, results.size()); assertNull(results.get(0));
 }
 @Test public void multipleImagesAndUntrustedPathsAreHandled() {
  Uri first = Uri.parse("content://media/images/1"), second = Uri.parse("content://media/images/2");
  ClipData clips = ClipData.newRawUri("photos", first); clips.addItem(new ClipData.Item(second));
  Intent multiple = new Intent(); multiple.setClipData(clips);
  assertArrayEquals(new Uri[]{first, second}, StartActivity.selectedFiles(Activity.RESULT_OK, multiple));
  assertNull(StartActivity.selectedFiles(Activity.RESULT_OK, new Intent().setData(Uri.parse("file:///private/data"))));
 }
 @Test public void failedPageCanRetryWithoutRecreatingApp() {
  StartActivity a = Robolectric.buildActivity(StartActivity.class).setup().get();
  ViewGroup root = a.findViewById(android.R.id.content);
  WebView original = (WebView) root.getChildAt(0);
  String failed = BuildConfig.STUDIO_URL + "own-ai.html";
  a.showLoadError(Uri.parse(failed));
  Button retry = root.findViewWithTag("studio-retry");
  assertNotNull(retry);
  assertTrue(retry.performClick());
  assertSame(original, root.getChildAt(0));
  assertEquals(failed, shadowOf(original).getLastLoadedUrl());
 }
 @Test public void retryRejectsUnsafeSchemes() {
  assertEquals(BuildConfig.STUDIO_URL, StartActivity.retryUrl(null));
  assertEquals(BuildConfig.STUDIO_URL, StartActivity.retryUrl(Uri.parse("file:///data/local")));
  assertEquals(BuildConfig.STUDIO_URL, StartActivity.retryUrl(Uri.parse("javascript:alert(1)")));
 }
 @Test public void studioUrlIsHttps() { assertTrue(BuildConfig.STUDIO_URL.startsWith("https://")); }
}
