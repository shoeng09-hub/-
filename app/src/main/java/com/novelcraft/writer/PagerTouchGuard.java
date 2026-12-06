package com.novelcraft.writer;

import android.view.View;
import android.view.ViewParent;

/** 让 ViewPager2 内的输入框、滑块优先处理自己的横向拖动。 */
public final class PagerTouchGuard {

    private PagerTouchGuard() {
    }

    public static void keepHorizontal(View... views) {
        if (views == null) return;
        for (View v : views) {
            if (v == null) continue;
            v.setOnTouchListener((view, event) -> {
                ViewParent parent = view.getParent();
                if (parent != null) {
                    parent.requestDisallowInterceptTouchEvent(true);
                }
                return false;
            });
        }
    }
}
