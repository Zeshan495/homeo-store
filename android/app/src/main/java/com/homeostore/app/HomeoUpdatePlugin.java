package com.homeostore.app;

import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

import androidx.core.content.FileProvider;
import androidx.core.content.pm.PackageInfoCompat;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URI;

/**
 * In-app update for the sideloaded APK.
 * JS: Capacitor.Plugins.HomeoUpdate.installApk({ url, size }) — downloads the APK from this app's
 * GitHub Releases, then opens Android's package installer ("Do you want to update this app?").
 * Android keeps the app's data because the new APK has the same package name and signing key.
 * Emits "progress" events: { fraction: 0..1 (or -1 if unknown), phase: "download" | "install" }.
 */
@CapacitorPlugin(name = "HomeoUpdate")
public class HomeoUpdatePlugin extends Plugin {

    private static final String ALLOWED_PREFIX = "https://github.com/Zeshan495/homeo-store/releases/download/";
    private static final String ASSET = "HomeoStore-android.apk";
    private volatile boolean busy = false;

    @PluginMethod
    public void getInfo(PluginCall call) {
        JSObject ret = new JSObject();
        try {
            PackageInfo pi = getContext().getPackageManager().getPackageInfo(getContext().getPackageName(), 0);
            ret.put("versionName", pi.versionName);
            ret.put("versionCode", PackageInfoCompat.getLongVersionCode(pi));
        } catch (PackageManager.NameNotFoundException e) {
            ret.put("versionName", "");
        }
        ret.put("canInstall", canInstall());
        call.resolve(ret);
    }

    private boolean canInstall() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return true;
        return getContext().getPackageManager().canRequestPackageInstalls();
    }

    @PluginMethod
    public void installApk(final PluginCall call) {
        final String url = call.getString("url", "");
        Long size = call.getLong("size", 0L);
        final long expected = size == null ? 0L : size;
        if (url == null || !url.startsWith(ALLOWED_PREFIX) || !url.endsWith("/" + ASSET)
                || url.substring(ALLOWED_PREFIX.length()).contains("..")) {
            call.reject("This update source is not allowed.", "denied");
            return;
        }
        if (!canInstall()) {
            // First time only: Android asks the user to allow HomeoStore to install updates.
            try {
                Intent i = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                        Uri.parse("package:" + getContext().getPackageName()));
                i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(i);
            } catch (Exception ignored) { }
            JSObject ret = new JSObject();
            ret.put("needsPermission", true);
            call.resolve(ret);
            return;
        }
        if (busy) {
            call.reject("An update is already in progress.", "busy");
            return;
        }
        busy = true;
        new Thread(() -> {
            HttpURLConnection conn = null;
            try {
                File dir = new File(getContext().getCacheDir(), "updates");
                if (!dir.exists() && !dir.mkdirs()) throw new Exception("Cannot create cache folder");
                File apk = new File(dir, ASSET);
                if (apk.exists()) apk.delete();

                // Follow GitHub's redirect to its download host manually (https only).
                String current = url;
                for (int hop = 0; hop < 6; hop++) {
                    conn = (HttpURLConnection) URI.create(current).toURL().openConnection();
                    conn.setInstanceFollowRedirects(false);
                    conn.setConnectTimeout(20000);
                    conn.setReadTimeout(30000);
                    conn.setRequestProperty("User-Agent", "HomeoStore-Android");
                    int code = conn.getResponseCode();
                    if (code >= 300 && code < 400) {
                        String loc = conn.getHeaderField("Location");
                        conn.disconnect();
                        conn = null;
                        if (loc == null || !loc.startsWith("https://")) throw new Exception("Bad redirect");
                        current = loc;
                        continue;
                    }
                    if (code != 200) throw new Exception("Download failed (HTTP " + code + ")");
                    break;
                }
                if (conn == null) throw new Exception("Too many redirects");

                long total = conn.getContentLengthLong();
                if (total <= 0) total = expected;
                long got = 0;
                long lastEmit = 0;
                try (InputStream in = conn.getInputStream(); OutputStream out = new FileOutputStream(apk)) {
                    byte[] buf = new byte[64 * 1024];
                    int n;
                    while ((n = in.read(buf)) != -1) {
                        out.write(buf, 0, n);
                        got += n;
                        long now = System.currentTimeMillis();
                        if (now - lastEmit > 150) {
                            lastEmit = now;
                            emit(total > 0 ? (double) got / total : -1, "download");
                        }
                    }
                }
                if (expected > 0 && got != expected) throw new Exception("Download incomplete. Please try again.");
                emit(1, "install");

                Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", apk);
                Intent install = new Intent(Intent.ACTION_VIEW);
                install.setDataAndType(uri, "application/vnd.android.package-archive");
                install.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(install);

                JSObject ret = new JSObject();
                ret.put("installerOpened", true);
                call.resolve(ret);
            } catch (Exception e) {
                call.reject(e.getMessage() == null ? "Update failed" : e.getMessage(), "download", e);
            } finally {
                if (conn != null) conn.disconnect();
                busy = false;
            }
        }).start();
    }

    private void emit(double fraction, String phase) {
        JSObject p = new JSObject();
        p.put("fraction", fraction); // -1 = size unknown
        p.put("phase", phase);
        notifyListeners("progress", p);
    }
}
