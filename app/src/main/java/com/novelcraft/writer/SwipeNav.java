package com.novelcraft.writer;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Rect;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;

/**
 * 顶层四个界面（首页 / 书库 / 创作 / 设置）左右滑动切换。
 *
 * - 必须拖动超过屏幕宽度的 55% 才切换，短滑不响应
 * - 切换时新旧页面同时水平平移，全程无黑边
 * - 输入框、滑块上的横向拖动不触发翻页
 */
public final class SwipeNav {

    private static final float SWITCH_RATIO = 0.55f;
    private static final float VERTICAL_RATIO = 1.2f;

    private static float downX;
    private static float downY;
    private static boolean ignoreGesture;

    private SwipeNav() {
    }

    public static void handle(Activity a, MotionEvent ev) {
        int action = ev.getActionMasked();
        if (action == MotionEvent.ACTION_DOWN) {
            downX = ev.getRawX();
            downY = ev.getRawY();
            ignoreGesture = isOnInputWidget(
                    a.getWindow().getDecorView(), downX, downY);
            // 清掉旧版本可能留下的位移
            View content = a.findViewById(android.R.id.content);
            if (content != null) {
                content.animate().cancel();
                content.setTranslationX(0f);
            }
            return;
        }
        if (action == MotionEvent.ACTION_CANCEL) {
            ignoreGesture = false;
            return;
        }
        if (action != MotionEvent.ACTION_UP) return;
        if (ignoreGesture) {
            ignoreGesture = false;
            return;
        }

        float dx = ev.getRawX() - downX;
        float dy = ev.getRawY() - downY;
        int width = a.getResources().getDisplayMetrics().widthPixels;
        // 必须有非常大的横向跨度，且明显是横滑
        if (Math.abs(dx) < width * SWITCH_RATIO) return;
        if (Math.abs(dx) < Math.abs(dy) * VERTICAL_RATIO) return;

        int index = indexOf(a);
        if (index < 0) return;
        int delta = dx > 0 ? -1 : 1;
        int target = (index + delta + 4) % 4;
        go(a, target, dx > 0);
    }

    public static void reset(Activity a) {
        if (a == null) return;
        View v = a.findViewById(android.R.id.content);
        if (v != null) {
            v.animate().cancel();
            v.setTranslationX(0f);
        }
        ignoreGesture = false;
    }

    private static int indexOf(Activity a) {
        if (a instanceof MainActivity) return 0;
        if (a instanceof LibraryActivity) return 1;
        if (a instanceof CreationSettingsActivity) return 2;
        if (a instanceof SettingsActivity) return 3;
        return -1;
    }

    private static void go(Activity a, int to, boolean fingerRight) {
        Class<?> cls;
        switch (to) {
            case 0: cls = MainActivity.class; break;
            case 1: cls = LibraryActivity.class; break;
            case 2: cls = CreationSettingsActivity.class; break;
            case 3: cls = SettingsActivity.class; break;
            default: return;
        }
        Intent it = new Intent(a, cls);
        if (to == 0) {
            it.addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        }
        a.startActivity(it);
        // 新旧页面同时平移：手指向右，旧页右移、新页从左侧跟进；反之亦然
        if (fingerRight) {
            a.overridePendingTransition(R.anim.slide_in_left, R.anim.slide_out_right);
        } else {
            a.overridePendingTransition(R.anim.slide_in_right, R.anim.slide_out_left);
        }
    }

    /** 输入框、滑块等需要自己处理横向拖动，避免误触发翻页。 */
    private static boolean isOnInputWidget(View v, float rawX, float rawY) {
        if (v == null || !v.isShown()) return false;
        String name = v.getClass().getSimpleName();
        boolean input = v instanceof android.widget.EditText
                || v instanceof android.widget.SeekBar
                || name.contains("LiquidGlassSlider")
                || v instanceof android.widget.HorizontalScrollView;
        if (input) {
            Rect r = new Rect();
            if (v.getGlobalVisibleRect(r) && r.contains((int) rawX, (int) rawY)) {
                return true;
            }
        }
        if (v instanceof ViewGroup) {
            ViewGroup g = (ViewGroup) v;
            for (int i = 0; i < g.getChildCount(); i++) {
                if (isOnInputWidget(g.getChildAt(i), rawX, rawY)) return true;
            }
        }
        return false;
    }
}
