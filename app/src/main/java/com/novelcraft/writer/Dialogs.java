package com.novelcraft.writer;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Context;
import android.content.ContextWrapper;
import android.content.res.ColorStateList;
import android.graphics.drawable.ColorDrawable;
import android.graphics.drawable.GradientDrawable;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.widget.AbsListView;
import android.widget.Button;
import android.widget.EditText;
import android.widget.ListView;
import android.widget.TextView;

/**
 * 统一弹窗：透明圆角卡片 + 跟随当前配色（含 7 套预设 / 自定义）。
 * 所有 Dialogs.builder(...) 统一改用 Dialogs.builder(...)，
 * 弹窗显示时自动套用主题色。
 */
public class Dialogs {

    /** 从任意 Context 里找出 Activity（用于读取当前调色板）。 */
    private static Activity activityOf(Context c) {
        Context cur = c;
        while (cur instanceof ContextWrapper) {
            if (cur instanceof Activity) return (Activity) cur;
            cur = ((ContextWrapper) cur).getBaseContext();
        }
        return null;
    }

    public static class Builder extends AlertDialog.Builder {
        private final Activity activity;

        public Builder(Context ctx) {
            super(ctx);
            this.activity = activityOf(ctx);
        }

        @Override
        public AlertDialog create() {
            AlertDialog dialog = super.create();
            if (activity != null) {
                dialog.setOnShowListener(d -> style((AlertDialog) d, activity));
            }
            return dialog;
        }
    }

    public static Builder builder(Context ctx) {
        return new Builder(ctx);
    }

    /** 弹窗显示后统一套色：透明卡片背景、标题/正文/按钮/输入框/列表全部跟随主题。 */
    public static void style(AlertDialog dialog, Activity a) {
        if (dialog == null || a == null) return;
        try {
            int[] p = ThemeManager.palette(a);
            int card = p[ThemeManager.P_CARD];
            int text = p[ThemeManager.P_TEXT];
            int sec = p[ThemeManager.P_TEXT_SEC];
            int hint = p[ThemeManager.P_HINT];
            int accent = p[ThemeManager.P_ACCENT];

            float density = a.getResources().getDisplayMetrics().density;
            int radius = (int) (20 * density);

            Window w = dialog.getWindow();
            if (w != null) {
                GradientDrawable bg = new GradientDrawable();
                bg.setShape(GradientDrawable.RECTANGLE);
                // 半透明卡片：能透出后面的内容，又保证文字清晰
                bg.setColor((card & 0x00FFFFFF) | 0xD9000000);
                bg.setCornerRadius(radius);
                bg.setStroke(Math.max(1, (int) density),
                        (accent & 0x00FFFFFF) | 0x66000000);
                w.setBackgroundDrawable(bg);
            }

            TextView title = dialog.findViewById(android.R.id.title);
            if (title != null) title.setTextColor(text);
            TextView message = dialog.findViewById(android.R.id.message);
            if (message != null) message.setTextColor(sec);

            styleButtons(dialog, a);
            View content = dialog.findViewById(android.R.id.content);
            if (content != null) styleContent(content, text, hint, accent);
            styleList(dialog, text, accent, density);
        } catch (Throwable ignored) {
        }
    }

    private static void styleButtons(AlertDialog dialog, Activity a) {
        int color = ThemeManager.buttonColor(a);
        float density = a.getResources().getDisplayMetrics().density;
        int padH = (int) (14 * density);
        int padV = (int) (7 * density);
        int radius = (int) (12 * density);
        int[] ids = {AlertDialog.BUTTON_POSITIVE, AlertDialog.BUTTON_NEGATIVE,
                AlertDialog.BUTTON_NEUTRAL};
        for (int id : ids) {
            Button b = dialog.getButton(id);
            if (b != null) {
                GradientDrawable bg = new GradientDrawable();
                bg.setColor(color);
                bg.setCornerRadius(radius);
                b.setBackground(bg);
                b.setTextColor(ThemeManager.onButtonColor());
                b.setPadding(padH, padV, padH, padV);
                b.setAllCaps(false);
            }
        }
    }

    private static void styleContent(View v, int text, int hint, int accent) {
        if (v instanceof Button) {
            return; // 按钮统一在 styleButtons 里处理
        }
        if (v instanceof EditText) {
            EditText e = (EditText) v;
            e.setTextColor(text);
            e.setHintTextColor(hint);
            try {
                e.setBackgroundTintList(ColorStateList.valueOf(accent));
            } catch (Throwable ignored) {
            }
        } else if (v instanceof TextView) {
            TextView t = (TextView) v;
            if (t.getId() == android.R.id.title || t.getId() == android.R.id.message) {
                return;
            }
            t.setTextColor(text);
        }
        if (v instanceof ViewGroup) {
            ViewGroup g = (ViewGroup) v;
            for (int i = 0; i < g.getChildCount(); i++) {
                styleContent(g.getChildAt(i), text, hint, accent);
            }
        }
    }

    /** 单选/多选/普通列表：给可见项上色，滚动复用后再补色。 */
    private static void styleList(AlertDialog dialog, int text, int accent, float density) {
        ListView list = dialog.findViewById(android.R.id.list);
        if (list == null) return;
        try {
            list.setDivider(new ColorDrawable((accent & 0x00FFFFFF) | 0x33000000));
            list.setDividerHeight(Math.max(1, (int) density));
        } catch (Throwable ignored) {
        }
        colorChildren(list, text);
        list.setOnScrollListener(new AbsListView.OnScrollListener() {
            @Override
            public void onScrollStateChanged(AbsListView view, int scrollState) {
            }

            @Override
            public void onScroll(AbsListView view, int firstVisibleItem, int visibleItemCount,
                                 int totalItemCount) {
                colorChildren(view, text);
            }
        });
    }

    private static void colorChildren(ViewGroup group, int color) {
        for (int i = 0; i < group.getChildCount(); i++) {
            View child = group.getChildAt(i);
            if (child instanceof TextView && !(child instanceof Button)) {
                ((TextView) child).setTextColor(color);
            }
            if (child instanceof ViewGroup) {
                colorChildren((ViewGroup) child, color);
            }
        }
    }

    public static void showHelp(final Activity activity) {
        builder(activity)
                .setTitle(R.string.help_title)
                .setMessage(R.string.help_faq)
                .setPositiveButton(R.string.btn_ok, null)
                .show();
    }
}
