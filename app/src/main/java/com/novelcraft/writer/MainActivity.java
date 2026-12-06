package com.novelcraft.writer;

import android.content.Intent;
import android.os.Bundle;
import android.widget.FrameLayout;

import androidx.annotation.NonNull;
import androidx.fragment.app.Fragment;
import androidx.fragment.app.FragmentActivity;
import androidx.viewpager2.adapter.FragmentStateAdapter;
import androidx.viewpager2.widget.ViewPager2;

import com.example.liquidglass.LiquidGlassTabBar;

import kotlin.Unit;

/**
 * 顶层容器：用 ViewPager2 承载 首页 / 书库 / 创作 / 设置 四页，
 * 左右滑动完全跟手、无黑边；底部 Dock 与页面同步。
 */
public class MainActivity extends FragmentActivity {

    private ViewPager2 pager;
    private LiquidGlassTabBar navBar;

    private String pendingAction;
    private PendingNovel pendingNovel;

    private static class PendingNovel {
        String title, content, genre, style, dir;
        int chapterLength, totalChapters;
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_pager);
        Sound.init(this);
        ThemeManager.apply(this);

        pager = findViewById(R.id.pager);
        navBar = findViewById(R.id.bottomNavBar);

        pager.setAdapter(new PagerAdapter(this));
        pager.setOffscreenPageLimit(3);
        pager.registerOnPageChangeCallback(new ViewPager2.OnPageChangeCallback() {
            @Override
            public void onPageSelected(int position) {
                if (navBar != null) navBar.setSelectedIndex(position);
                if (position == 0) {
                    applyPendingAction();
                    applyPendingNovel();
                }
            }
        });

        if (navBar != null) {
            navBar.setSelectedIndex(0);
            navBar.setOnTabSelected(index -> {
                if (index != null && pager != null) {
                    Sound.click(MainActivity.this);
                    goToPage(index);
                }
                return Unit.INSTANCE;
            });
        }

        handleIntent(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleIntent(intent);
    }

    private void handleIntent(Intent intent) {
        if (intent == null) return;
        String action = intent.getStringExtra("action");
        if (action == null) return;
        intent.removeExtra("action");
        pendingAction = action;
        if (pager != null) {
            pager.setCurrentItem(0, false);
            pager.post(this::applyPendingAction);
        }
    }

    @Override
    public void onBackPressed() {
        if (pager != null && pager.getCurrentItem() != 0) {
            pager.setCurrentItem(0, true);
        } else {
            super.onBackPressed();
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        ThemeManager.apply(this);
    }

    /** 切换顶层页面：跨多页时直接快速到位，相邻页平滑滑动。 */
    public void switchTo(int index) {
        goToPage(index);
    }

    private void goToPage(int index) {
        if (pager == null) return;
        int current = pager.getCurrentItem();
        // 距离超过一页时不再慢慢滑过中间页，直接到位
        boolean smooth = Math.abs(index - current) <= 1;
        pager.setCurrentItem(index, smooth);
    }

    public MainPageFragment getMainPage() {
        if (pager == null) return null;
        Fragment f = getSupportFragmentManager().findFragmentByTag("f0");
        return f instanceof MainPageFragment ? (MainPageFragment) f : null;
    }

    /** 书库“新建”：回到首页，并清空首页和创作页的全部编辑内容。 */
    public void startNewNovel() {
        pendingAction = "new";
        if (pager == null) {
            MainPageFragment f = getMainPage();
            if (f != null) f.newNovel();
            return;
        }
        pager.setCurrentItem(0, true);
        pager.post(this::applyPendingAction);
    }

    public void applyPendingAction() {
        if (pendingAction == null) return;
        MainPageFragment f = getMainPage();
        if (f != null && f.getView() != null) {
            String action = pendingAction;
            pendingAction = null;
            f.handleAction(action);
        }
    }

    /** 书库选择“继续写”时调用：切回首页并载入这本书。 */
    public void loadNovelFromLibrary(String title, String content, String genre, String style,
                                     int chapterLength, int totalChapters, String dir) {
        PendingNovel p = new PendingNovel();
        p.title = title;
        p.content = content;
        p.genre = genre;
        p.style = style;
        p.chapterLength = chapterLength;
        p.totalChapters = totalChapters;
        p.dir = dir;
        pendingNovel = p;
        if (pager != null) {
            pager.setCurrentItem(0, true);
            pager.post(this::applyPendingNovel);
        }
    }

    public void applyPendingNovel() {
        if (pendingNovel == null) return;
        MainPageFragment f = getMainPage();
        if (f != null && f.getView() != null) {
            PendingNovel p = pendingNovel;
            pendingNovel = null;
            f.loadNovelFromLibrary(p.title, p.content, p.genre, p.style,
                    p.chapterLength, p.totalChapters, p.dir);
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        SaveHelper.handleSafResult(this, requestCode, resultCode, data);
    }

    private static class PagerAdapter extends FragmentStateAdapter {
        PagerAdapter(FragmentActivity activity) {
            super(activity);
        }

        @NonNull
        @Override
        public Fragment createFragment(int position) {
            switch (position) {
                case 1:
                    return new LibraryPageFragment();
                case 2:
                    return new CreationPageFragment();
                case 3:
                    return new SettingsPageFragment();
                default:
                    return new MainPageFragment();
            }
        }

        @Override
        public int getItemCount() {
            return 4;
        }
    }
}
