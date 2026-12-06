package com.novelcraft.writer;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.widget.Toast;

import com.novelcraft.writer.NovelService.Chapter;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.InetAddress;
import java.net.URL;
import java.util.List;

/** 处理 shaonianwenshu://import?... 深链：从局域网分享端下载小说并直接收录进书库。 */
public class LanImportActivity extends Activity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        ThemeManager.apply(this);

        Intent intent = getIntent();
        Uri data = intent == null ? null : intent.getData();
        if (data == null) {
            finish();
            return;
        }
        String rawTitle = data.getQueryParameter("t");
        String rawUrl = data.getQueryParameter("u");
        String rawWorldUrl = data.getQueryParameter("w");
        if (rawUrl == null || rawUrl.trim().isEmpty()) {
            Toast.makeText(this, R.string.lan_import_bad, Toast.LENGTH_SHORT).show();
            finish();
            return;
        }
        final String title = (rawTitle == null || rawTitle.trim().isEmpty()) ? "局域网分享" : rawTitle.trim();
        final String url = rawUrl.trim();
        final String worldUrl = rawWorldUrl == null ? "" : rawWorldUrl.trim();

        final AlertDialog dialog = Dialogs.builder(this)
                .setTitle(R.string.lan_import_title)
                .setMessage(getString(worldUrl.isEmpty()
                        ? R.string.lan_importing : R.string.lan_importing_world, title))
                .setCancelable(false)
                .show();

        new Thread(() -> {
            String content = null;
            String world = null;
            String error = null;
            String worldError = null;
            try {
                content = downloadText(url);
            } catch (Exception e) {
                error = String.valueOf(e.getMessage());
            }
            if (worldUrl != null && !worldUrl.isEmpty()) {
                try {
                    String rawWorld = downloadText(worldUrl);
                    String clean = TextSanitizer.cleanJson(rawWorld);
                    if (!isValidWorld(clean)) throw new IllegalArgumentException("地图 JSON 无效");
                    world = clean;
                } catch (Exception e) {
                    worldError = String.valueOf(e.getMessage());
                }
            }

            final String fContent = content;
            final String fWorld = world;
            final String fError = error;
            final String fWorldError = worldError;
            runOnUiThread(() -> {
                try {
                    dialog.dismiss();
                } catch (Exception ignored) {
                }
                if (fContent == null || fContent.trim().isEmpty()) {
                    Toast.makeText(this,
                            getString(R.string.lan_import_failed, fError == null ? "内容为空" : fError),
                            Toast.LENGTH_LONG).show();
                    finish();
                    return;
                }
                try {
                    List<Chapter> chapters = SaveHelper.splitChapters(fContent);
                    File dir = SaveHelper.saveLibrary(this, title, chapters, "", "", 1000, 0, null);
                    boolean savedWorld = fWorld != null && !fWorld.trim().isEmpty();
                    if (savedWorld) {
                        int through = SaveHelper.getWorldThroughChapter(fWorld);
                        if (through <= 0) through = chapters.size();
                        SaveHelper.saveWorld(this, title, dir, fWorld, through);
                    }
                    Toast.makeText(this,
                            getString(savedWorld ? R.string.lan_import_done_world
                                    : R.string.lan_import_done, title),
                            Toast.LENGTH_LONG).show();
                    if (fWorldError != null && !fWorldError.isEmpty()) {
                        Toast.makeText(this,
                                getString(R.string.lan_import_world_failed, title, fWorldError),
                                Toast.LENGTH_LONG).show();
                    }
                    startActivity(new Intent(this, LibraryActivity.class));
                } catch (Exception e) {
                    Toast.makeText(this,
                            getString(R.string.lan_import_failed, String.valueOf(e.getMessage())),
                            Toast.LENGTH_LONG).show();
                }
                finish();
            });
        }).start();
    }

    private static boolean isValidWorld(String json) {
        if (json == null || json.trim().isEmpty()) return false;
        try {
            return new JSONObject(json).has("events");
        } catch (Exception e) {
            return false;
        }
    }

    private static String downloadText(String rawUrl) throws Exception {
        Exception last = null;
        for (int attempt = 0; attempt < 3; attempt++) {
            try {
                return downloadOnce(rawUrl);
            } catch (Exception e) {
                last = e;
                if (attempt < 2) {
                    try {
                        Thread.sleep(350);
                    } catch (InterruptedException ignored) {
                    }
                }
            }
        }
        throw last == null ? new Exception("下载失败") : last;
    }

    private static String downloadOnce(String rawUrl) throws Exception {
        if (!isAllowedLanUrl(rawUrl)) {
            throw new IllegalArgumentException("仅允许导入同一局域网内的地址");
        }
        HttpURLConnection conn = (HttpURLConnection) new URL(rawUrl).openConnection();
        try {
            conn.setConnectTimeout(8000);
            conn.setReadTimeout(30000);
            conn.setInstanceFollowRedirects(false);
            conn.setUseCaches(false);
            int code = conn.getResponseCode();
            if (code < 200 || code >= 300) {
                throw new IllegalStateException("HTTP " + code);
            }
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            try (InputStream in = conn.getInputStream()) {
                byte[] buf = new byte[8192];
                int n;
                while ((n = in.read(buf)) != -1) {
                    out.write(buf, 0, n);
                }
            }
            return TextSanitizer.decode(out.toByteArray());
        } finally {
            conn.disconnect();
        }
    }

    /** 只允许导入同一局域网/本机的 HTTP(S) 地址，防止被外部深链利用去请求任意公网 URL。 */
    private static boolean isAllowedLanUrl(String raw) {
        try {
            URL u = new URL(raw);
            String protocol = u.getProtocol();
            if (!"http".equalsIgnoreCase(protocol) && !"https".equalsIgnoreCase(protocol)) {
                return false;
            }
            InetAddress addr = InetAddress.getByName(u.getHost());
            return addr.isSiteLocalAddress() || addr.isLoopbackAddress();
        } catch (Exception e) {
            return false;
        }
    }
}
