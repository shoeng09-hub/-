package com.novelcraft.writer;

import android.app.AlertDialog;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.os.Bundle;
import android.text.InputType;
import android.view.View;
import android.widget.AdapterView;
import android.widget.ArrayAdapter;
import com.example.liquidglass.LiquidGlassButton;
import com.example.liquidglass.LiquidGlassChip;
import android.widget.EditText;
import android.widget.Spinner;
import android.widget.TextView;
import android.widget.Toast;
import android.media.MediaPlayer;

import java.util.ArrayList;
import java.util.List;

public class SettingsActivity extends android.app.Activity {

    private static final String[] PROVIDERS = {
            "DeepSeek（深度求索）",
            "英伟达 NVIDIA",
            "OpenAI",
            "月之暗面 Kimi",
            "通义千问 Qwen",
            "智谱 GLM",
            "硅基流动 SiliconFlow",
            "零一万物 Yi",
            "百度文心 ERNIE",
            "腾讯混元 Hunyuan",
            "字节豆包 Doubao",
            "MiniMax 稀宇",
            "讯飞星火 Spark",
            "自定义"
    };
    private static final String[] BASES = {
            "https://api.deepseek.com",
            "https://integrate.api.nvidia.com",
            "https://api.openai.com",
            "https://api.moonshot.cn",
            "https://dashscope.aliyuncs.com/compatible-mode/v1",
            "https://open.bigmodel.cn/api/paas/v4",
            "https://api.siliconflow.cn",
            "https://api.lingyiwanwu.com",
            "https://qianfan.baidubce.com/v2",
            "https://api.hunyuan.cloud.tencent.com/v1",
            "https://ark.cn-beijing.volces.com/api/v3",
            "https://api.minimax.chat/v1",
            "https://spark-api-open.xf-yun.com/v1",
            ""
    };
    private static final String[] MODELS = {
            "deepseek-chat|deepseek-reasoner",
            "deepseek-ai/deepseek-v4-pro-0813|deepseek-ai/deepseek-v4-flash-0731|nvidia/nemotron-3-super-120b-a12b|nvidia/llama-3.1-nemotron-70b-instruct|moonshotai/kimi-k3|writer/palmyra-creative-122b|meta/muse-glimmer-30b",
            "gpt-4o-mini|gpt-4o|gpt-4.1-mini|gpt-4.1",
            "moonshot-v1-8k|moonshot-v1-32k|moonshot-v1-128k",
            "qwen-plus|qwen-max|qwen-turbo|qwen2.5-72b-instruct",
            "glm-4-plus|glm-4-air|glm-4-flash",
            "deepseek-ai/DeepSeek-V3|Qwen/Qwen2.5-72B-Instruct|meta-llama/Llama-3.3-70B-Instruct",
            "yi-lightning|yi-large",
            "ernie-4.0-turbo-8k|ernie-4.0-8k|ernie-3.5-8k|ernie-speed-8k",
            "hunyuan-turbo|hunyuan-pro|hunyuan-standard",
            "doubao-1-5-pro-32k-250115|doubao-1-5-lite-32k-250115|deepseek-v3-250324",
            "MiniMax-Text-01|abab6.5s-chat",
            "generalv3.5|4.0Ultra|lite",
            ""
    };

    private EditText etBaseUrl, etApiKey, etModel;
    private Spinner spinnerProvider, spinnerModel;
    private android.widget.Button btnToggleKey;
    private LiquidGlassButton btnTest, btnSave;
    private Spinner spThemeMode;
    private EditText etCustomBg, etCustomText;
    private View llCustomColors;
    private boolean themeSpinnerReady = false;
    private int currentThemeSel = 0;
    private Toast toast;

    private NovelService service;
    private boolean keyVisible = false;
    private String CUSTOM = "";
    private final List<String> modelOptions = new ArrayList<>();
    private MediaPlayer mClickPlayer;

    @Override
    protected void onResume() {
        super.onResume();
        SwipeNav.reset(this);
        GlassNav.correct(this);
        ThemeManager.apply(this);
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_settings);
        ThemeManager.apply(this);

        CUSTOM = getString(R.string.model_custom);
        service = new NovelService(this);
        etBaseUrl = findViewById(R.id.etBaseUrl);
        etApiKey = findViewById(R.id.etApiKey);
        etModel = findViewById(R.id.etModel);
        spinnerProvider = findViewById(R.id.spinnerProvider);
        spinnerModel = findViewById(R.id.spinnerModel);
        btnToggleKey = findViewById(R.id.btnToggleKey);
        btnTest = findViewById(R.id.btnTest);
        btnSave = findViewById(R.id.btnSave);

        setupBottomNav();
        setupExtraSettings();
        setupTheme();

        ArrayAdapter<String> pa = new ArrayAdapter<>(this, android.R.layout.simple_spinner_item, PROVIDERS);
        pa.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);
        spinnerProvider.setAdapter(pa);

        spinnerProvider.setOnItemSelectedListener(new AdapterView.OnItemSelectedListener() {
            @Override
            public void onItemSelected(AdapterView<?> parent, View view, int position, long id) {
                if (!BASES[position].isEmpty()) {
                    etBaseUrl.setText(BASES[position]);
                }
                buildModelSpinner(position);
                etApiKey.setText(service.getProviderKey(PROVIDERS[position]));
                service.saveProvider(PROVIDERS[position]);
            }

            @Override
            public void onNothingSelected(AdapterView<?> parent) {
            }
        });

        android.widget.Button btnPaste = findViewById(R.id.btnPaste);
        btnPaste.setOnClickListener(v -> {
            try { pasteKey(); } catch (Throwable e) { showToast("粘贴失败：" + e.getMessage()); }
        });
        btnToggleKey.setOnClickListener(v -> {
            try { toggleKeyVisible(); } catch (Throwable e) { showToast("切换失败：" + e.getMessage()); }
        });
        btnTest.setOnClickListener(v -> {
            try { testConnection(); } catch (Exception e) { showToast("测试失败：" + e.getMessage()); }
            playClickSound();
        });
        btnSave.setOnClickListener(v -> {
            try { saveSettings(); } catch (Exception e) { showToast("保存失败：" + e.getMessage()); }
            playClickSound();
        });

        loadSettings();
        findViewById(android.R.id.content).post(() -> ThemeManager.apply(this));
    }

    private void playClickSound() {
        try {
            if (mClickPlayer != null) {
                mClickPlayer.release();
                mClickPlayer = null;
            }
            mClickPlayer = MediaPlayer.create(this, R.raw.click_sound);
            if (mClickPlayer != null) {
                mClickPlayer.setOnCompletionListener(m -> {
                    m.release();
                    mClickPlayer = null;
                });
                mClickPlayer.start();
            }
        } catch (Exception ignored) {
        }
    }

    private void buildModelSpinner(int providerIndex) {
        modelOptions.clear();
        String all = MODELS[providerIndex];
        for (String s : all.split("\\|")) {
            if (!s.isEmpty()) modelOptions.add(s.trim());
        }
        modelOptions.add(CUSTOM);
        ArrayAdapter<String> a = new ArrayAdapter<>(this, android.R.layout.simple_spinner_item, modelOptions);
        a.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);
        spinnerModel.setAdapter(a);
        spinnerModel.setOnItemSelectedListener(new AdapterView.OnItemSelectedListener() {
            @Override
            public void onItemSelected(AdapterView<?> parent, View view, int position, long id) {
                boolean custom = modelOptions.get(position).equals(CUSTOM);
                etModel.setVisibility(custom ? View.VISIBLE : View.GONE);
                if (custom) {
                    etModel.requestFocus();
                } else {
                    etModel.setText(modelOptions.get(position));
                }
            }

            @Override
            public void onNothingSelected(AdapterView<?> parent) {
            }
        });
        etModel.setVisibility(View.GONE);
        if (!modelOptions.isEmpty()) etModel.setText(modelOptions.get(0));
    }

    private void loadSettings() {
        etBaseUrl.setText(service.getApiBaseUrl());
        etApiKey.setText(service.getApiKey());
        String savedModel = service.getModel();

        int idx = 0;
        String savedProvider = service.getProvider();
        for (int i = 0; i < PROVIDERS.length; i++) {
            if (PROVIDERS[i].equals(savedProvider)) {
                idx = i;
                break;
            }
            if (!BASES[i].isEmpty() && BASES[i].equalsIgnoreCase(service.getApiBaseUrl())) {
                idx = i;
            }
        }
        spinnerProvider.setSelection(idx);
        buildModelSpinner(idx);
        int m = modelOptions.indexOf(savedModel);
        if (m >= 0) {
            spinnerModel.setSelection(m);
            etModel.setText(savedModel);
        } else if (!savedModel.isEmpty()) {
            int custom = modelOptions.indexOf(CUSTOM);
            spinnerModel.setSelection(custom);
            etModel.setText(savedModel);
        }
    }

    private void pasteKey() {
        ClipboardManager cm = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
        if (cm != null && cm.hasPrimaryClip()) {
            ClipData clip = cm.getPrimaryClip();
            if (clip != null && clip.getItemCount() > 0) {
                CharSequence text = clip.getItemAt(0).getText();
                if (text != null && text.length() > 0) {
                    etApiKey.setText(text.toString().trim());
                    etApiKey.setSelection(etApiKey.getText().length());
                    showToast(getString(R.string.toast_pasted));
                    return;
                }
            }
        }
        showToast(getString(R.string.toast_no_clipboard));
    }

    private void toggleKeyVisible() {
        keyVisible = !keyVisible;
        // 用 TransformationMethod 切换可见性，不重建 inputType，
        // 避免部分系统（含 Android 16 / 小米）在密码框上触发输入法/自动填充崩溃
        if (keyVisible) {
            etApiKey.setTransformationMethod(
                    android.text.method.HideReturnsTransformationMethod.getInstance());
            btnToggleKey.setText(getString(R.string.btn_hide));
        } else {
            etApiKey.setTransformationMethod(
                    android.text.method.PasswordTransformationMethod.getInstance());
            btnToggleKey.setText(getString(R.string.btn_show));
        }
        try {
            etApiKey.setSelection(etApiKey.getText().length());
        } catch (Throwable ignored) {
        }
    }

    private String baseUrl() {
        return etBaseUrl.getText().toString().trim();
    }

    private String apiKey() {
        return etApiKey.getText().toString().trim();
    }

    private String model() {
        int pos = spinnerModel.getSelectedItemPosition();
        if (pos < 0 || pos >= modelOptions.size()) return etModel.getText().toString().trim();
        String sel = modelOptions.get(pos);
        if (sel.equals(CUSTOM)) {
            return etModel.getText().toString().trim();
        }
        return sel;
    }

    private String provider() {
        int pos = spinnerProvider.getSelectedItemPosition();
        return (pos < 0) ? PROVIDERS[0] : PROVIDERS[pos];
    }

    private void testConnection() {
        if (!validateFields()) return;
        // 测试连接前先把当前输入写入临时配置，否则测试的仍是上一次保存的旧 Key。
        service.saveSettings(baseUrl(), apiKey(), model());
        service.saveProviderKey(provider(), apiKey());
        btnTest.setEnabled(false);
        showToast(getString(R.string.toast_testing));
        service.testConnection(new NovelService.TestCallback() {
            @Override
            public void onSuccess() {
                btnTest.setEnabled(true);
                showToast(getString(R.string.toast_success));
            }

            @Override
            public void onError(String error) {
                btnTest.setEnabled(true);
                showToast(getString(R.string.toast_failed, error));
            }
        });
    }

    private void saveSettings() {
        if (!validateFields()) return;
        service.saveSettings(baseUrl(), apiKey(), model());
        service.saveProviderKey(provider(), apiKey());
        service.saveProvider(provider());
        showToast(getString(R.string.settings_saved));
        finish();
    }

    private boolean validateFields() {
        if (baseUrl().isEmpty()) {
            showToast(getString(R.string.error_base_url_empty));
            return false;
        }
        if (apiKey().isEmpty()) {
            showToast(getString(R.string.error_api_key_empty));
            return false;
        }
        if (model().isEmpty()) {
            showToast(getString(R.string.error_model_empty));
            return false;
        }
        return true;
    }

    private void setupExtraSettings() {
        // 创作偏好
        android.content.SharedPreferences prefs = getSharedPreferences("editor_prefs", MODE_PRIVATE);
        LiquidGlassChip cb = findViewById(R.id.cbDefaultAutoRevise);
        cb.setChecked(prefs.getBoolean("default_auto_revise", false));
        cb.setOnCheckedChangeListener((buttonView, isChecked) ->
                prefs.edit().putBoolean("default_auto_revise", isChecked).apply());

        LiquidGlassChip music = findViewById(R.id.cbGenerateMusic);
        music.setChecked(prefs.getBoolean(MusicPlayer.PREF_ENABLED, false));
        music.setOnCheckedChangeListener((buttonView, isChecked) ->
                prefs.edit().putBoolean(MusicPlayer.PREF_ENABLED, isChecked).apply());

        // 关于与致谢
        findViewById(R.id.btnAboutThanks).setOnClickListener(v -> showAbout());

        // 帮助
        findViewById(R.id.btnHelp).setOnClickListener(v -> Dialogs.showHelp(this));

        // 关于版本
        TextView tvVer = findViewById(R.id.tvAboutVersion);
        tvVer.setText(getString(R.string.about_version, appVersionName()));

        // 数据管理
        findViewById(R.id.btnClearCache).setOnClickListener(v -> clearCache());
        findViewById(R.id.btnResetPrefs).setOnClickListener(v -> confirmResetPrefs());

        // 公告
        findViewById(R.id.btnViewAnnouncements).setOnClickListener(v -> showAnnouncements());
        loadAnnouncement();

        // 开发日志
        findViewById(R.id.btnDevLog).setOnClickListener(v -> showDevLog());
    }

    private void loadAnnouncement() {
        final TextView tv = findViewById(R.id.tvAnnouncement);
        tv.setText(R.string.announcement_loading);
        VipManager.checkWenshuAnnouncement(this, (text, isNew) -> {
            runOnUiThread(() -> {
                TextView t = findViewById(R.id.tvAnnouncement);
                if (t != null) t.setText((text == null || text.isEmpty()) ? getString(R.string.announcement_none) : text);
            });
        });
        new android.os.Handler(android.os.Looper.getMainLooper()).postDelayed(() -> {
            if (tv != null && getString(R.string.announcement_loading).equals(tv.getText().toString())) {
                tv.setText(R.string.announcement_none);
            }
        }, 6000);
    }

    private void showAnnouncements() {
        VipManager.fetchWenshuAnnouncements(this, history -> runOnUiThread(() -> showAnnouncementsDialog(history)));
    }

    private void showAnnouncementsDialog(java.util.List<org.json.JSONObject> history) {
        StringBuilder sb = new StringBuilder();
        if (history == null || history.isEmpty()) {
            history = VipManager.getWenshuAnnouncementHistory(this);
        }
        if (history == null || history.isEmpty()) {
            sb.append(getString(R.string.announcement_none));
        } else {
            for (org.json.JSONObject o : history) {
                try {
                    int v = o.optInt("v", 0);
                    String t = o.optString("t", "");
                    sb.append("【v").append(v).append("】 ").append(t).append("\n\n");
                } catch (Exception ignored) {
                }
            }
        }
        Dialogs.builder(this)
                .setTitle(R.string.btn_view_announcements)
                .setMessage(sb.toString().trim())
                .setPositiveButton(R.string.btn_close, null)
                .show();
    }

    private void showDevLog() {
        Dialogs.builder(this)
                .setTitle(R.string.settings_section_devlog)
                .setMessage(R.string.dev_log_content)
                .setPositiveButton(R.string.btn_close, null)
                .show();
    }

    @Override
    public boolean dispatchTouchEvent(android.view.MotionEvent event) {
        SwipeNav.handle(this, event);
        return super.dispatchTouchEvent(event);
    }

    private void setupTheme() {
        spThemeMode = findViewById(R.id.spThemeMode);
        llCustomColors = findViewById(R.id.llCustomColors);
        etCustomBg = findViewById(R.id.etCustomBg);
        etCustomText = findViewById(R.id.etCustomText);
        LiquidGlassButton btnApplyTheme = findViewById(R.id.btnApplyTheme);

        final String[] presets = {"", "bamboo", "ocean", "sakura", "forest", "violet", ""};
        String[] modes = {
                getString(R.string.theme_dark),
                getString(R.string.theme_bamboo),
                getString(R.string.theme_ocean),
                getString(R.string.theme_sakura),
                getString(R.string.theme_forest),
                getString(R.string.theme_violet),
                getString(R.string.theme_custom)
        };
        ArrayAdapter<String> ta = new ArrayAdapter<>(this, android.R.layout.simple_spinner_item, modes);
        ta.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);
        spThemeMode.setAdapter(ta);

        etCustomBg.setText(ThemeManager.toHex(ThemeManager.getBg(this)));
        etCustomText.setText(ThemeManager.toHex(ThemeManager.getText(this)));

        String mode = ThemeManager.getMode(this);
        int sel = 0;
        if (ThemeManager.MODE_CUSTOM.equals(mode)) {
            sel = 6;
        } else if (ThemeManager.MODE_PRESET.equals(mode)) {
            String pk = ThemeManager.getPreset(this);
            for (int i = 1; i <= 5; i++) {
                if (presets[i].equals(pk)) {
                    sel = i;
                    break;
                }
            }
        }
        currentThemeSel = sel;
        llCustomColors.setVisibility(currentThemeSel == 6 ? View.VISIBLE : View.GONE);

        spThemeMode.setOnItemSelectedListener(new AdapterView.OnItemSelectedListener() {
            @Override
            public void onItemSelected(AdapterView<?> parent, View view, int position, long id) {
                if (!themeSpinnerReady || position == currentThemeSel) {
                    return;
                }
                llCustomColors.setVisibility(position == 6 ? View.VISIBLE : View.GONE);
                if (position == 6) {
                    ThemeManager.setMode(SettingsActivity.this, ThemeManager.MODE_CUSTOM);
                    applyCustomColors();
                } else if (position == 0) {
                    ThemeManager.setMode(SettingsActivity.this, ThemeManager.MODE_DARK);
                } else {
                    ThemeManager.setMode(SettingsActivity.this, ThemeManager.MODE_PRESET);
                    ThemeManager.setPreset(SettingsActivity.this, presets[position]);
                }
                currentThemeSel = position;
                ThemeManager.forceApply(SettingsActivity.this);
                recreate();
            }

            @Override
            public void onNothingSelected(AdapterView<?> parent) {
            }
        });
        spThemeMode.setSelection(currentThemeSel);
        themeSpinnerReady = true;

        btnApplyTheme.setOnClickListener(v -> {
            applyCustomColors();
            showToast(getString(R.string.theme_applied));
            recreate();
        });
    }

    private void applyCustomColors() {
        int bg = ThemeManager.parseColor(etCustomBg.getText().toString(), ThemeManager.getBg(this));
        int tx = ThemeManager.parseColor(etCustomText.getText().toString(), ThemeManager.getText(this));
        ThemeManager.setCustom(this, bg, tx);
        etCustomBg.setText(ThemeManager.toHex(bg));
        etCustomText.setText(ThemeManager.toHex(tx));
    }

    private String appVersionName() {
        try {
            return getPackageManager().getPackageInfo(getPackageName(), 0).versionName;
        } catch (Exception e) {
            return "2.8.0";
        }
    }

    private void clearCache() {
        try {
            java.io.File cache = getCacheDir();
            deleteRecursive(cache);
            showToast(getString(R.string.cache_cleared));
        } catch (Exception e) {
            showToast(getString(R.string.cache_cleared));
        }
    }

    private void deleteRecursive(java.io.File f) {
        if (f == null || !f.exists()) return;
        java.io.File[] fs = f.listFiles();
        if (fs != null) for (java.io.File c : fs) deleteRecursive(c);
        f.delete();
    }

    private void confirmResetPrefs() {
        Dialogs.builder(this)
                .setTitle(R.string.btn_reset_prefs)
                .setMessage(R.string.reset_prefs_confirm)
                .setPositiveButton(R.string.btn_ok, (d, w) -> {
                    getSharedPreferences("editor_prefs", MODE_PRIVATE).edit().clear().apply();
                    showToast(getString(R.string.prefs_reset));
                })
                .setNegativeButton(R.string.btn_cancel, null)
                .show();
    }

    private void showAbout() {
        View content = getLayoutInflater().inflate(R.layout.dialog_support, null);
        Dialogs.builder(this)
                .setTitle(R.string.about_thanks_title)
                .setView(content)
                .setPositiveButton(R.string.btn_close, null)
                .show();
    }

    private void setupBottomNav() {
        GlassNav.setup(this, 3, index -> {
            playClickSound();
            GlassNav.navigate(this, index);
        });
    }

    private void goMain(String action) {
        Intent it = new Intent(this, MainActivity.class);
        it.addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        if (action != null) it.putExtra("action", action);
        startActivity(it);
    }

    private void showToast(String msg) {
        if (toast != null) toast.cancel();
        toast = Toast.makeText(this, msg, Toast.LENGTH_LONG);
        toast.show();
    }

    @Override
    protected void onDestroy() {
        super.onDestroy();
        service.shutdown();
    }
}
