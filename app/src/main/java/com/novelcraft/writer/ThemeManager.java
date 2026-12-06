package com.novelcraft.writer;

import android.app.Activity;
import android.content.Context;
import android.content.res.ColorStateList;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.drawable.ColorDrawable;
import android.graphics.drawable.Drawable;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import com.example.liquidglass.LiquidGlassButton;
import android.widget.Button;
import android.widget.CompoundButton;
import android.widget.EditText;
import android.widget.TextView;

import com.novelcraft.writer.glass.GlassWallpaper;
import com.novelcraft.writer.glass.GlassWallpaperDrawable;

import java.lang.reflect.Field;
import java.util.WeakHashMap;

/**
 * 运行时配色管理：暗黑（默认）/ 明亮（3.8.3 配色）/ 自定义（自定背景色 + 文字色）。
 * 只改视觉，不动任何控件 id 与业务逻辑。
 *
 * 关键点：每个控件第一次被着色时，把它原来的“资源色”记在 tag 里；
 * 之后任何一次切换都基于这个原始色重新映射到目标调色板，
 * 因此可在三种主题间反复切换而不会出现颜色残留/混色。
 */
public class ThemeManager {

    public static final String PREFS = "editor_prefs";
    public static final String KEY_MODE = "theme_mode";
    public static final String KEY_BG = "theme_bg";
    public static final String KEY_TEXT = "theme_text";

    public static final String MODE_DARK = "dark";
    public static final String MODE_LIGHT = "light";
    public static final String MODE_CUSTOM = "custom";
    public static final String MODE_PRESET = "preset";
    public static final String KEY_PRESET = "theme_preset";

    // 避免同一 Activity 每次 onResume 都重复设置昂贵的玻璃参数
    private static final WeakHashMap<Activity, String> GLASS_APPLIED = new WeakHashMap<>();

    // 默认配色（暗黑）
    private static final int DEF_BG = 0xFF121212;
    private static final int DEF_TEXT = 0xFFF5F5F5;

    // 调色板下标
    private static final int P_BG = 0;          // 背景
    public static final int P_CARD = 1;        // 卡片
    private static final int P_CARD_SOFT = 2;   // 次级卡片/输入框
    public static final int P_TEXT = 3;        // 主文字
    public static final int P_TEXT_SEC = 4;    // 次文字
    public static final int P_HINT = 5;        // 提示
    public static final int P_ACCENT = 6;      // primary_color
    private static final int P_ACCENT_DARK = 7; // primary_dark
    private static final int P_SECONDARY = 8;   // secondary_color
    private static final int P_ACCENT2 = 9;     // accent_color
    private static final int P_ON_ACCENT = 10;  // button_text
    private static final int P_HEADER = 11;     // 顶栏
    private static final int P_ERROR = 12;      // error
    private static final int P_ON_PRIMARY = 13; // on_primary_text
    private static final int P_NOVEL = 14;      // novel_text

    public static String getPreset(Context c) {
        return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY_PRESET, "ink");
    }

    public static void setPreset(Context c, String key) {
        // 用 commit 确保紧接着的 apply() 一定能读到新预设，避免按钮还停在上一个主题。
        c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(KEY_PRESET, key).commit();
    }

    /** 预设主题列表（顺序与设置页下拉一致）。 */
    public static final String[] PRESET_KEYS = {
            "bamboo", "ocean", "sakura", "forest", "violet", "warm", "paper"
    };

    /** 亮色系预设（状态栏图标、玻璃色调需要反色）。 */
    public static boolean isLight(Context c) {
        String mode = getMode(c);
        if (MODE_LIGHT.equals(mode)) return true;
        if (MODE_PRESET.equals(mode)) {
            String p = getPreset(c);
            return "warm".equals(p) || "paper".equals(p);
        }
        return false;
    }

    public static String getMode(Context c) {
        android.content.SharedPreferences p =
                c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        String mode = p.getString(KEY_MODE, MODE_DARK);
        // 旧版本保存的「明亮白 / 暖阳 / 素纸」已经移除，自动回落到墨夜金。
        if (MODE_LIGHT.equals(mode)) {
            p.edit().putString(KEY_MODE, MODE_DARK).commit();
            return MODE_DARK;
        }
        if (MODE_PRESET.equals(mode)) {
            String preset = p.getString(KEY_PRESET, "ink");
            if (!isSupportedPreset(preset)) {
                p.edit().putString(KEY_MODE, MODE_DARK).commit();
                return MODE_DARK;
            }
        }
        return mode;
    }

    private static boolean isSupportedPreset(String preset) {
        return "bamboo".equals(preset)
                || "ocean".equals(preset)
                || "sakura".equals(preset)
                || "forest".equals(preset)
                || "violet".equals(preset);
    }

    public static void setMode(Context c, String mode) {
        c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(KEY_MODE, mode).commit();
    }

    public static int getBg(Context c) {
        return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getInt(KEY_BG, DEF_BG);
    }

    public static int getText(Context c) {
        return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getInt(KEY_TEXT, DEF_TEXT);
    }

    public static void setCustom(Context c, int bg, int text) {
        c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
                .putInt(KEY_BG, bg).putInt(KEY_TEXT, text).commit();
    }

    /** 当前主题的窗口底色；预设主题也必须使用自己的背景色，否则暖阳/素纸会变成黑底深字。 */
    public static int backgroundColor(Context c) {
        String mode = getMode(c);
        if (MODE_LIGHT.equals(mode)) return 0xFFFFFFFF;
        if (MODE_CUSTOM.equals(mode)) return getBg(c);
        if (MODE_PRESET.equals(mode)) return presetPalette(getPreset(c))[P_BG];
        return 0xFF000000;
    }

    /** 按钮/主要操作使用的深色主题色：青竹=深绿，海盐蓝=深蓝，默认=深墨蓝。 */
    public static int buttonColor(Activity a) {
        String mode = getMode(a);
        if (MODE_PRESET.equals(mode)) {
            switch (getPreset(a)) {
                case "bamboo": return 0xFF2F5D45;
                case "ocean":  return 0xFF2A567F;
                case "sakura": return 0xFF7D3F58;
                case "forest": return 0xFF3F5A2C;
                case "violet": return 0xFF4F3C78;
                case "warm":   return 0xFF8A5526;
                case "paper":  return 0xFF3D5A6B;
                default:       return 0xFF2E4A5F;
            }
        }
        // 墨夜金 / 自定义：使用深金色按钮，不再用蓝色辅助色。
        int base = palette(a)[P_ACCENT_DARK];
        return blend(base, 0xFF000000, 0.25f);
    }

    /** 深色按钮上的文字统一用白色。 */
    public static int onButtonColor() {
        return 0xFFFFFFFF;
    }

    /** LiquidGlassButton / Chip 的底色：直接用不透明深主题色，保证不会被黑底吃掉。 */
    public static int buttonGlassTint(Activity a) {
        return 0xFF000000 | (buttonColor(a) & 0xFFFFFF);
    }

    /** 运行期设置文字颜色的统一入口：明亮模式一律黑色，其余返回资源色。 */
    public static int textColor(Activity a, int resId) {
        if (MODE_LIGHT.equals(getMode(a))) return 0xFF000000;
        if (MODE_PRESET.equals(getMode(a))) return palette(a)[P_TEXT];
        return a.getResources().getColor(resId);
    }

    /** 在 Activity 的 onResume/onCreate 调用，按当前配置给整棵视图树着色（幂等，可重复调用）。 */
    public static void apply(Activity a) {
        int[] p = palette(a);
        boolean light = isLight(a);
        String themeKey = themeKey(a);
        boolean themeChanged = !themeKey.equals(GLASS_APPLIED.get(a));
        if (themeChanged) {
            // 主题切换时清空底图缓存，否则旧主题的背景会被玻璃卡片继续采样。
            GlassWallpaper.invalidate();
        }
        try {
            Window window = a.getWindow();
            // 液态玻璃底：窗口背景铺满壁纸，状态栏/导航栏透明，内容透过玻璃才能“被折射”
            window.setStatusBarColor(Color.TRANSPARENT);
            window.setNavigationBarColor(Color.TRANSPARENT);
            // 同主题反复 onResume 时不换新 Drawable，避免反复触发窗口重绘；
            // 主题真正变化时必须换新，强制整窗和子 View 重新绘制。
            if (themeChanged || !(window.getDecorView().getBackground() instanceof GlassWallpaperDrawable)) {
                window.setBackgroundDrawable(new GlassWallpaperDrawable(a));
            }
        } catch (Exception ignored) {
        }
        View decor = a.getWindow().getDecorView();
        int vis = 0;
        if (light) {
            vis |= View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                vis |= View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
            }
        }
        decor.setSystemUiVisibility(vis);
        View content = a.findViewById(android.R.id.content);
        if (content instanceof ViewGroup) {
            ViewGroup g = (ViewGroup) content;
            for (int i = 0; i < g.getChildCount(); i++) {
                applyView(g.getChildAt(i), p, a, themeKey);
            }
        }
        if (themeChanged) {
            setupLiquidGlass(a);
            GLASS_APPLIED.put(a, themeKey);
            decor.invalidate();
        }
    }

    private static String themeKey(Activity a) {
        return getMode(a) + "|" + getPreset(a) + "|" + getBg(a) + "|" + getText(a);
    }

    /** 强制重扫整棵视图树：用于设置页切换主题，确保所有按钮/Chip 立即换成新主题色。 */
    public static void forceApply(Activity a) {
        GLASS_APPLIED.remove(a);
        View content = a.findViewById(android.R.id.content);
        clearThemeTags(content);
        apply(a);
    }

    private static void clearThemeTags(View v) {
        if (v == null) return;
        v.setTag(R.id.theme_applied_key, null);
        if (v instanceof ViewGroup) {
            ViewGroup g = (ViewGroup) v;
            for (int i = 0; i < g.getChildCount(); i++) {
                clearThemeTags(g.getChildAt(i));
            }
        }
    }

    /** 液态玻璃组件设置：只有会拖动/滚动的内容才动态采样，其余静态采样（安卓 12 省性能）。 */
    private static void setupLiquidGlass(Activity a) {
        boolean light = isLight(a);
        try {
            View nav = a.findViewById(R.id.bottomNavBar);
            if (nav instanceof com.example.liquidglass.LiquidGlassView) {
                com.example.liquidglass.LiquidGlassView g = (com.example.liquidglass.LiquidGlassView) nav;
                g.setEnableDynamicBackground(true);
                g.setCollectFrameStats(false);
                g.setEnableAdaptiveTint(false);
                g.setEnablePressEffect(false);
                g.setEnableSensorHighlight(false);
                g.setHighQualityBlur(false);
                g.setEnableOptimizedCapture(true);
                g.setEnableChromaticAberration(false);
                g.setEnableChromaticDispersion(false);
                g.setDownsampleScale(2);
                g.setGlassTint(light ? 0x14000000 : 0x26FFFFFF);
                if (nav instanceof com.example.liquidglass.LiquidGlassTabBar) {
                    ((com.example.liquidglass.LiquidGlassTabBar) nav)
                            .setSelectedTintColor(light ? 0xFF000000 : 0xFFFFFFFF);
                }
            }
        } catch (Throwable ignored) {
        }
        int[] staticIds = {R.id.cardHero, R.id.cardNovel};
        for (int id : staticIds) {
            try {
                View v = a.findViewById(id);
                if (v instanceof com.example.liquidglass.LiquidGlassView) {
                    com.example.liquidglass.LiquidGlassView g = (com.example.liquidglass.LiquidGlassView) v;
                    g.setEnableDynamicBackground(false);
                    g.setCollectFrameStats(false);
                    g.setEnableAdaptiveTint(false);
                    g.setGlassTint(light ? 0x1A000000 : 0x1FFFFFFF);
                }
            } catch (Throwable ignored) {
            }
        }
    }

    private static void applyView(View v, int[] p, Activity a, String themeKey) {
        if (themeKey.equals(v.getTag(R.id.theme_applied_key))) {
            // 已着色过的容器仍要继续往下找：ViewPager2 会在此后动态加入 Fragment 的 View。
            // 只跳过叶子节点，否则新页面的按钮会一直是旧颜色/黑色。
            if (v instanceof ViewGroup) {
                ViewGroup g = (ViewGroup) v;
                for (int i = 0; i < g.getChildCount(); i++) {
                    applyView(g.getChildAt(i), p, a, themeKey);
                }
            }
            return;
        }
        v.setTag(R.id.theme_applied_key, themeKey);
        if (v instanceof TextView
                && isInside(v, com.example.liquidglass.LiquidGlassSlider.class)) {
            ((TextView) v).setTextColor(onButtonColor());
            return;
        }
        // 库自带控件（LiquidGlassButton / TabBar / Chip）的标签由库管理；
        // 但背景是纯黑/纯白，这里直接给出确定性的文字色，兼容安卓 12（无自适应着色）
        if (v.getParent() instanceof com.example.liquidglass.LiquidGlassButton
                || v.getParent() instanceof com.example.liquidglass.LiquidGlassChip) {
            // 按钮和可选 Chip 改成深色主题色后，文字统一用白色。
            if (v instanceof TextView) {
                ((TextView) v).setTextColor(onButtonColor());
            }
            return;
        }
        if (v.getParent() instanceof com.example.liquidglass.LiquidGlassTabBar) {
            if (v instanceof TextView) {
                String mode = getMode(a);
                if (MODE_LIGHT.equals(mode)) {
                    ((TextView) v).setTextColor(0xFF000000);
                } else if (MODE_PRESET.equals(mode)) {
                    ((TextView) v).setTextColor(palette(a)[P_TEXT]);
                } else if (MODE_CUSTOM.equals(mode)) {
                    ((TextView) v).setTextColor(getText(a));
                } else {
                    ((TextView) v).setTextColor(0xFFF5F5F5);
                }
            }
            return;
        }
        // 所有液态玻璃控件：只保留静态玻璃质感，关闭动态采样/按压弹性/传感器高光，
        // 避免首页大块玻璃和大量玻璃按钮持续重绘导致卡顿。
        if (v instanceof com.example.liquidglass.LiquidGlassView) {
            com.example.liquidglass.LiquidGlassView g = (com.example.liquidglass.LiquidGlassView) v;
            g.setEnableAdaptiveTint(false);
            g.setCollectFrameStats(false);
            g.setEnableDynamicBackground(false);
            g.setEnablePressEffect(false);
            g.setEnableSensorHighlight(false);
            g.setHighQualityBlur(false);
            g.setEnableOptimizedCapture(true);
            g.setEnableChromaticAberration(false);
            g.setEnableChromaticDispersion(false);
            g.setDownsampleScale(2);
            if (v instanceof com.example.liquidglass.LiquidGlassChip) {
                // 创作偏好等选项 Chip 也要跟随主题色，不再固定黑玻璃。
                com.example.liquidglass.LiquidGlassChip chip =
                        (com.example.liquidglass.LiquidGlassChip) v;
                g.setMaterial(com.example.liquidglass.GlassMaterial.CLEAR);
                g.setEnableBackdropBlur(false);
                g.setGlassTint(buttonGlassTint(a));
                chip.setCheckedTint(buttonColor(a));
                chip.setTextColor(onButtonColor());
            } else if (v instanceof LiquidGlassButton) {
                // 按钮改成深色主题色，并关闭按钮级背景模糊，减少首页大量按钮的重绘开销。
                g.setMaterial(com.example.liquidglass.GlassMaterial.CLEAR);
                g.setEnableBackdropBlur(false);
                g.setGlassTint(buttonGlassTint(a));
                ((LiquidGlassButton) v).setTextColor(onButtonColor());
            } else if (v instanceof com.example.liquidglass.LiquidGlassSlider) {
                // 单章字数滑块也跟随主题色，避免只有文字变、滑块仍是黑玻璃。
                g.setMaterial(com.example.liquidglass.GlassMaterial.CLEAR);
                g.setEnableBackdropBlur(false);
                g.setGlassTint(buttonGlassTint(a));
                final com.example.liquidglass.LiquidGlassSlider slider =
                        (com.example.liquidglass.LiquidGlassSlider) v;
                themeSlider(slider, a);
                v.post(() -> themeSlider(slider, a));
            } else {
                g.setGlassTint(isLight(a) ? 0x12000000 : 0x1AFFFFFF);
            }
        }
        // 1) 容器背景
        if (v instanceof ViewGroup
                && !(v instanceof LiquidGlassButton)
                && !(v instanceof com.example.liquidglass.LiquidGlassChip)
                && !(v instanceof CompoundButton) && !(v instanceof EditText)) {
            Drawable d = v.getBackground();
            if (d instanceof GradientDrawable) {
                if (isHeaderGradient(v, a)) {
                    d.mutate();
                    if (isLight(a)) {
                        ((GradientDrawable) d).setColors(new int[]{p[P_HEADER], p[P_BG]});
                    } else {
                        // 液态玻璃：顶部只留一层极淡的暗色压暗，露出壁纸
                        ((GradientDrawable) d).setColors(new int[]{0x40000000, 0x14000000, 0x00000000});
                    }
                } else {
                    d.mutate();
                    ((GradientDrawable) d).setColor(p[P_CARD]);
                }
            } else if (d instanceof ColorDrawable) {
                Integer target = resolveBg(v, ((ColorDrawable) d).getColor(), a, p);
                if (target != null) v.setBackgroundColor(target);
            }
        }

        // 2) 文字
        if (v instanceof EditText) {
            EditText e = (EditText) v;
            e.setTextColor(p[P_TEXT]);
            e.setHintTextColor(p[P_HINT]);
            Drawable d = e.getBackground();
            if (d instanceof GradientDrawable) {
                d.mutate();
                ((GradientDrawable) d).setColor(p[P_CARD_SOFT]);
            }
        } else if (v instanceof Button) {
            // 标准 Button（AI 质量评审、大纲重新生成等）统一改成深色主题色，不再固定金色。
            Button b = (Button) v;
            int button = buttonColor(a);
            Drawable bg = b.getBackground();
            if (bg instanceof GradientDrawable) {
                bg.mutate();
                ((GradientDrawable) bg).setColor(button);
            } else {
                b.setBackgroundTintList(ColorStateList.valueOf(button));
            }
            b.setTextColor(onButtonColor());
        } else if (v instanceof TextView) {
            TextView t = (TextView) v;
            t.setTextColor(resolveText(t, a, p));
        }

        if (v instanceof ViewGroup) {
            ViewGroup g = (ViewGroup) v;
            for (int i = 0; i < g.getChildCount(); i++) {
                applyView(g.getChildAt(i), p, a, themeKey);
            }
        }
        // 关键：主题切换后强制重绘。否则 glassBackdrop / 玻璃卡片可能继续显示旧背景。
        v.invalidate();
    }

    private static boolean isInside(View v, Class<?> type) {
        android.view.ViewParent parent = v.getParent();
        while (parent instanceof View) {
            if (type.isInstance(parent)) return true;
            parent = ((View) parent).getParent();
        }
        return false;
    }

    /** LiquidGlassSlider 的轨道颜色是私有 Paint，只能用反射把主题色写进去。 */
    private static void themeSlider(com.example.liquidglass.LiquidGlassSlider slider, Activity a) {
        try {
            int button = buttonColor(a);
            Field labelField = slider.getClass().getDeclaredField("label");
            labelField.setAccessible(true);
            Object label = labelField.get(slider);
            if (label instanceof TextView) {
                ((TextView) label).setTextColor(onButtonColor());
            }
            setPaintColor(slider, "trackPaint", (0x66 << 24) | (button & 0xFFFFFF));
            setPaintColor(slider, "tickPaint", (0x99 << 24)
                    | (blend(button, 0xFFFFFFFF, 0.30f) & 0xFFFFFF));
            setPaintColor(slider, "fillPaint", button);
            setPaintColor(slider, "thumbPaint", 0xFFFFFFFF);
            setPaintColor(slider, "haloPaint", 0x33FFFFFF);
            slider.invalidate();
        } catch (Throwable ignored) {
        }
    }

    private static void setPaintColor(Object target, String field, int color) {
        try {
            Field f = target.getClass().getDeclaredField(field);
            f.setAccessible(true);
            Object value = f.get(target);
            if (value instanceof Paint) {
                ((Paint) value).setColor(color);
            }
        } catch (Throwable ignored) {
        }
    }

    // ---- 着色解析：优先识别“资源键色”，否则回退到已记忆的原始键色 ----
    // 这样既能覆盖 Java 运行期设置的资源色（如底部导航选中态），
    // 又能在多次切换主题后仍基于原始键色重新映射，杜绝颜色残留。

    private static int resolveText(TextView t, Activity a, int[] p) {
        int cur = t.getCurrentTextColor();
        // 明亮模式：所有文字统一黑色（先记录原始色，切回暗黑/自定义时能正确恢复）
        if (MODE_LIGHT.equals(getMode(a))) {
            if (t.getTag(R.id.theme_orig_text) == null) {
                t.setTag(R.id.theme_orig_text, cur);
            }
            return 0xFF000000;
        }
        if (isTextKey(cur, a)) {
            t.setTag(R.id.theme_orig_text, cur);
            return mapText(cur, a, p);
        }
        Integer tag = (Integer) t.getTag(R.id.theme_orig_text);
        if (tag != null) return mapText(tag, a, p);
        return cur;
    }

    private static Integer resolveBg(View v, int cur, Activity a, int[] p) {
        if (isBgKey(cur, a)) {
            v.setTag(R.id.theme_orig_bg, cur);
            return mapBg(cur, a, p);
        }
        Integer tag = (Integer) v.getTag(R.id.theme_orig_bg);
        if (tag != null) return mapBg(tag, a, p);
        return null;
    }

    private static int resolveTint(View v, int cur, Activity a, int[] p) {
        if (isTintKey(cur, a)) {
            v.setTag(R.id.theme_orig_tint, cur);
            return mapTint(cur, a, p);
        }
        Integer tag = (Integer) v.getTag(R.id.theme_orig_tint);
        if (tag != null) return mapTint(tag, a, p);
        return 0;
    }

    private static boolean isTextKey(int cur, Activity a) {
        return cur == key(a, R.color.primary_text)
                || cur == key(a, R.color.secondary_text)
                || cur == key(a, R.color.hint_text)
                || cur == key(a, R.color.button_text)
                || cur == key(a, R.color.on_primary_text)
                || cur == key(a, R.color.novel_text)
                || cur == key(a, R.color.primary_color);
    }

    private static boolean isBgKey(int cur, Activity a) {
        return cur == key(a, R.color.background)
                || cur == key(a, R.color.header_bar)
                || cur == key(a, R.color.surface);
    }

    private static boolean isTintKey(int cur, Activity a) {
        return cur == key(a, R.color.primary_color)
                || cur == key(a, R.color.primary_dark)
                || cur == key(a, R.color.secondary_color)
                || cur == key(a, R.color.accent_color)
                || cur == key(a, R.color.surface)
                || cur == key(a, R.color.surface_soft)
                || cur == key(a, R.color.error);
    }

    private static boolean isHeaderGradient(View v, Activity a) {
        Boolean tag = (Boolean) v.getTag(R.id.theme_is_header);
        if (tag == null) {
            Drawable d = v.getBackground();
            Drawable hg = a.getResources().getDrawable(R.drawable.header_gradient, a.getTheme());
            tag = d != null && hg != null
                    && d.getConstantState() != null
                    && d.getConstantState().equals(hg.getConstantState());
            v.setTag(R.id.theme_is_header, tag);
        }
        return tag;
    }

    // ---- 映射（原始色 -> 当前主题目标色）----

    private static int mapText(int cur, Activity a, int[] p) {
        if (cur == key(a, R.color.primary_text)) return p[P_TEXT];
        if (cur == key(a, R.color.secondary_text)) return p[P_TEXT_SEC];
        if (cur == key(a, R.color.hint_text)) return p[P_HINT];
        if (cur == key(a, R.color.button_text)) return p[P_ON_ACCENT];
        if (cur == key(a, R.color.on_primary_text)) return p[P_ON_PRIMARY];
        if (cur == key(a, R.color.novel_text)) return p[P_NOVEL];
        if (cur == key(a, R.color.primary_color)) return p[P_ACCENT];
        return cur;
    }

    private static Integer mapBg(int cur, Activity a, int[] p) {
        // 液态玻璃：页面底色/顶栏全部透明，让窗口壁纸透出来
        if (cur == key(a, R.color.background)) return Color.TRANSPARENT;
        if (cur == key(a, R.color.header_bar)) return Color.TRANSPARENT;
        if (cur == key(a, R.color.surface)) return p[P_CARD];
        return null;
    }

    private static int mapTint(int cur, Activity a, int[] p) {
        if (cur == key(a, R.color.primary_color)) return p[P_ACCENT];
        if (cur == key(a, R.color.primary_dark)) return p[P_ACCENT_DARK];
        if (cur == key(a, R.color.secondary_color)) return p[P_SECONDARY];
        if (cur == key(a, R.color.accent_color)) return p[P_ACCENT2];
        if (cur == key(a, R.color.surface)) return p[P_CARD];
        if (cur == key(a, R.color.surface_soft)) return p[P_CARD_SOFT];
        if (cur == key(a, R.color.error)) return p[P_ERROR];
        return 0;
    }

    private static int key(Activity a, int res) {
        return a.getResources().getColor(res);
    }

    /**
     * 调色板。暗黑 = 当前 colors.xml 资源值（保持不变）；
     * 明亮 = 3.8.3 原始配色；自定义 = 用户背景色 + 文字色推导。
     */
    public static int[] palette(Activity a) {
        String mode = getMode(a);
        if (MODE_PRESET.equals(mode)) {
            return presetPalette(getPreset(a));
        }
        if (MODE_LIGHT.equals(mode)) {
            // 明亮：纯白背景
            return new int[]{
                    0xFFFFFFFF, // BG background
                    0xFFFFFFFF, // CARD surface
                    0xFFF5F5F5, // CARD_SOFT surface_soft
                    0xFF000000, // TEXT primary_text
                    0xFF333333, // TEXT_SEC secondary_text
                    0xFF666666, // HINT hint_text
                    0xFF93B590, // ACCENT primary_color
                    0xFF6E8A6C, // ACCENT_DARK primary_dark
                    0xFFA9C0A7, // SECONDARY secondary_color
                    0xFF7E9B7B, // ACCENT2 accent_color
                    0xFF000000, // ON_ACCENT button_text
                    0xFFFFFFFF, // HEADER header_bar
                    0xFFA8504C, // ERROR error
                    0xFF000000, // ON_PRIMARY on_primary_text
                    0xFF000000  // NOVEL novel_text
            };
        }
        if (MODE_CUSTOM.equals(mode)) {
            int bg = getBg(a);
            int tx = getText(a);
            return new int[]{
                    bg,
                    blend(bg, tx, 0.08f),
                    blend(bg, tx, 0.14f),
                    tx,
                    blend(tx, bg, 0.35f),
                    blend(tx, bg, 0.50f),
                    0xFFC9A961,
                    0xFFA8843C,
                    0xFF4A90E2,
                    0xFFC9A961,
                    0xFF121212,
                    blend(bg, tx, 0.06f),
                    0xFFE57373,
                    tx,
                    tx
            };
        }
        // 暗黑（默认）：纯黑背景
        return new int[]{
                0xFF000000, // BG
                0xFF0A0A0A, // CARD
                0xFF141414, // CARD_SOFT
                0xFFF5F5F5, // TEXT
                0xFFB0B0B0, // TEXT_SEC
                0xFF7A7A7A, // HINT
                0xFFC9A961, // ACCENT
                0xFFA8843C, // ACCENT_DARK
                0xFF4A90E2, // SECONDARY
                0xFFC9A961, // ACCENT2
                0xFF121212, // ON_ACCENT
                0xFF000000, // HEADER
                0xFFE57373, // ERROR
                0xFFF5F5F5, // ON_PRIMARY
                0xFFE8E8E8  // NOVEL
        };
    }

    /** 7 套预设配色：青竹 / 海盐蓝 / 樱粉 / 森野 / 紫霞 / 暖阳 / 素纸。 */
    private static int[] presetPalette(String key) {
        switch (key) {
            case "bamboo":
                return new int[]{0xFF0B1410,0xFF12201A,0xFF1A2C23,0xFFEAF5EE,0xFFB7CDBF,
                        0xFF7E9A88,0xFF7FB89A,0xFF5A8F74,0xFF88C0A8,0xFF9BD4B8,
                        0xFF08130E,0xFF0E1B15,0xFFE57373,0xFFEAF5EE,0xFFDCEBE2};
            case "ocean":
                return new int[]{0xFF0A1220,0xFF101C2E,0xFF17283D,0xFFEAF2FF,0xFFB4C6DE,
                        0xFF7C91AC,0xFF6FA8DC,0xFF4C7FB3,0xFF8FC7F0,0xFFA8D8FF,
                        0xFF07111D,0xFF0C1726,0xFFFF8A80,0xFFEAF2FF,0xFFDCE8F7};
            case "sakura":
                return new int[]{0xFF1A1015,0xFF241720,0xFF30202B,0xFFF9EDF3,0xFFD8B8C8,
                        0xFFA98496,0xFFE8A0BF,0xFFC97FA2,0xFFF2B8D0,0xFFF7CBDD,
                        0xFF20101A,0xFF1F1319,0xFFFF8A80,0xFFF9EDF3,0xFFF2E2EA};
            case "forest":
                return new int[]{0xFF0D130D,0xFF141D14,0xFF1D2A1D,0xFFEDF5E8,0xFFB9CCB0,
                        0xFF8AA07F,0xFF9CCB7A,0xFF74A057,0xFFB5D99C,0xFFCDE8B8,
                        0xFF0B1408,0xFF111A11,0xFFE57373,0xFFEDF5E8,0xFFE2EEDB};
            case "violet":
                return new int[]{0xFF110D1A,0xFF1A1426,0xFF251C35,0xFFF1ECFA,0xFFC3B6DA,
                        0xFF9585AE,0xFFB49CE8,0xFF8F76C9,0xFFCDB8F2,0xFFDCCBF7,
                        0xFF140E20,0xFF161021,0xFFFF8A80,0xFFF1ECFA,0xFFE8E0F4};
            case "warm":
                return new int[]{0xFFFFF8EE,0xFFFFFDF8,0xFFF7EDDD,0xFF3A2E22,0xFF6B5A47,
                        0xFF9A8874,0xFFD9A05B,0xFFB87F3D,0xFFE8C08A,0xFFCE9450,
                        0xFF2A1D0E,0xFFFFF3E0,0xFFB34A45,0xFF3A2E22,0xFF3A2E22};
            case "paper":
                return new int[]{0xFFF7F7F5,0xFFFFFFFF,0xFFEFEFEC,0xFF26282B,0xFF5A5F66,
                        0xFF9096A0,0xFF6F8FA8,0xFF527186,0xFF9DB4C4,0xFF7E9CB4,
                        0xFF101820,0xFFF1F1EE,0xFFA8504C,0xFF26282B,0xFF26282B};
            default: // ink（默认暗夜金，与内置暗黑一致）
                return new int[]{0xFF000000,0xFF0A0A0A,0xFF141414,0xFFF5F5F5,0xFFB0B0B0,
                        0xFF7A7A7A,0xFFC9A961,0xFFA8843C,0xFF4A90E2,0xFFC9A961,
                        0xFF121212,0xFF000000,0xFFE57373,0xFFF5F5F5,0xFFE8E8E8};
        }
    }

    private static int blend(int a, int b, float f) {
        int ar = (a >> 16) & 0xFF, ag = (a >> 8) & 0xFF, ab = a & 0xFF;
        int br = (b >> 16) & 0xFF, bg = (b >> 8) & 0xFF, bb = b & 0xFF;
        int r = Math.round(ar + (br - ar) * f);
        int g = Math.round(ag + (bg - ag) * f);
        int bl = Math.round(ab + (bb - ab) * f);
        return 0xFF000000 | (r << 16) | (g << 8) | bl;
    }

    /** 解析 "#RRGGBB" 或 "RRGGBB"；失败返回 fallback。 */
    public static int parseColor(String s, int fallback) {
        if (s == null) return fallback;
        s = s.trim();
        if (s.startsWith("#")) s = s.substring(1);
        if (s.length() != 6) return fallback;
        try {
            return 0xFF000000 | Integer.parseInt(s, 16);
        } catch (Exception e) {
            return fallback;
        }
    }

    public static String toHex(int color) {
        return String.format("#%06X", 0xFFFFFF & color);
    }
}
