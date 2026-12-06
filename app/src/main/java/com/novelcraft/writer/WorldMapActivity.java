package com.novelcraft.writer;

import android.app.Activity;
import android.os.Bundle;
import android.util.Log;
import android.view.View;
import android.webkit.ConsoleMessage;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.Toast;

import java.io.File;
import java.nio.charset.StandardCharsets;

/**
 * 内置 Aurora3D 世界地图：用本地 assets/world 启动一个仅监听 127.0.0.1 的
 * 静态 HTTP 服务，再交给 WebView 加载。这样 ES Module、fetch(JSON)、字体
 * 都能按正常 Web 规则工作，不需要申请外部存储权限。
 */
public class WorldMapActivity extends Activity {

    private static final String TAG = "WorldMapActivity";
    private AssetHttpServer server;
    private WebView webView;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_world_map);
        ThemeManager.apply(this);

        webView = findViewById(R.id.worldWebView);
        webView.setBackgroundColor(0xFF04070B);

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setCacheMode(WebSettings.LOAD_NO_CACHE);
        settings.setMediaPlaybackRequiresUserGesture(false);

        webView.setWebViewClient(new WebViewClient());
        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onConsoleMessage(ConsoleMessage message) {
                Log.d(TAG, message.message() + " @" + message.sourceId() + ":" + message.lineNumber());
                return true;
            }
        });

        Button back = findViewById(R.id.btnWorldBack);
        back.setOnClickListener(v -> finish());

        try {
            server = new AssetHttpServer(this, "world");
            server.start();

            String worldJson = getIntent().getStringExtra("world_json");
            String dirPath = getIntent().getStringExtra("dir");
            File novelDir = null;
            if (dirPath != null && !dirPath.trim().isEmpty()) {
                novelDir = new File(dirPath);
            }
            if (novelDir != null && (worldJson == null || worldJson.trim().isEmpty())) {
                worldJson = SaveHelper.getWorld(novelDir);
            }
            if (worldJson != null && !worldJson.trim().isEmpty()) {
                server.putDynamicFile("world-data.json",
                        worldJson.getBytes(StandardCharsets.UTF_8));
                webView.loadUrl(server.getUrl() + "world-loader.html?world=world-data.json");
            } else {
                webView.loadUrl(server.getUrl() + "world.html");
            }
        } catch (Exception e) {
            Log.e(TAG, "无法启动世界地图", e);
            Toast.makeText(this, "无法启动世界地图：" + e.getMessage(), Toast.LENGTH_LONG).show();
            finish();
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (webView != null) webView.onResume();
    }

    @Override
    protected void onPause() {
        if (webView != null) webView.onPause();
        super.onPause();
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
        } else {
            super.onBackPressed();
        }
    }

    @Override
    protected void onDestroy() {
        if (server != null) {
            server.stop();
            server = null;
        }
        if (webView != null) {
            webView.loadUrl("about:blank");
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }
}
