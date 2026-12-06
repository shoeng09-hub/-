package com.novelcraft.writer;

import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.SharedPreferences;
import android.graphics.Typeface;
import android.media.MediaPlayer;
import android.os.Bundle;
import android.text.Layout;
import android.text.SpannableStringBuilder;
import android.text.Spanned;
import android.text.StaticLayout;
import android.text.TextPaint;
import android.text.style.AlignmentSpan;
import android.text.style.RelativeSizeSpan;
import android.text.style.StyleSpan;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

import com.example.liquidglass.LiquidGlassButton;

import java.io.File;
import java.util.ArrayList;
import java.util.List;

/**
 * 章节阅读页：
 * - 上下滑：整本书连续滚动，每章开头是居中大标题
 * - 左右翻：整本书真实分页，每章先显示大标题页，再逐页翻正文，
 *            翻完本章自动进入下一章标题页
 * 顶部按钮可切换模式，选择会被记住。
 */
public class ChapterContentActivity extends android.app.Activity {

    private static final String PREFS = "editor_prefs";
    private static final String KEY_READING_MODE = "reading_mode";
    private static final String MODE_VERTICAL = "vertical";
    private static final String MODE_HORIZONTAL = "horizontal";
    private static final int SWIPE_THRESHOLD = 90;
    private static final float CONTENT_SP = 16f;
    private static final float TITLE_SP = 26f;

    private MediaPlayer mClickPlayer;
    private FrameLayout pageContainer;
    private ScrollView page1, page2;
    private TextView tvContent1, tvContent2, tvTitle, tvPageHint;
    private Button btnMode;

    private String chapterTitle = "";
    private String chapterBody = "";
    private String readingMode = MODE_VERTICAL;

    private final List<NovelService.Chapter> chapters = new ArrayList<>();
    private final List<Page> pages = new ArrayList<>();
    private int currentPage = 0;
    private int currentChapterIndex = 0;
    private int startChapterIndex = 0;
    private boolean isFlipping = false;
    private boolean paginationLoading = false;
    private int builtWidth = 0, builtHeight = 0;

    private int[] chapterOffsets = new int[0];

    private float downX = 0f;
    private float downY = 0f;

    private static class Page {
        final int chapterIndex;
        final boolean title;
        final String text;

        Page(int chapterIndex, boolean title, String text) {
            this.chapterIndex = chapterIndex;
            this.title = title;
            this.text = text == null ? "" : text;
        }
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_chapter_content);
        ThemeManager.apply(this);

        SharedPreferences prefs = getSharedPreferences(PREFS, MODE_PRIVATE);
        readingMode = prefs.getString(KEY_READING_MODE, MODE_VERTICAL);

        tvTitle = findViewById(R.id.tvTitle);
        tvContent1 = findViewById(R.id.tvContent1);
        tvContent2 = findViewById(R.id.tvContent2);
        tvPageHint = findViewById(R.id.tvPageHint);
        pageContainer = findViewById(R.id.pageContainer);
        page1 = findViewById(R.id.page1);
        page2 = findViewById(R.id.page2);
        btnMode = findViewById(R.id.btnMode);
        Button btnCopy = findViewById(R.id.btnCopy);
        LiquidGlassButton btnBack = findViewById(R.id.btnBack);
        android.view.View btnExport = findViewById(R.id.btnExport);

        tvPageHint.bringToFront();

        String title = getIntent().getStringExtra("title");
        String content = getIntent().getStringExtra("content");
        if (title == null) title = "";
        if (content == null) content = "";
        chapterTitle = title;
        chapterBody = content;

        // 读取整本书（有目录时），否则退回单章
        String dirPath = getIntent().getStringExtra("dir");
        if (dirPath != null && !dirPath.isEmpty()) {
            chapters.addAll(SaveHelper.loadChapters(new File(dirPath)));
        }
        if (chapters.isEmpty()) {
            chapters.add(new NovelService.Chapter(
                    chapterTitle.isEmpty() ? getString(R.string.chapter_content_title) : chapterTitle,
                    chapterBody));
        }
        startChapterIndex = getIntent().getIntExtra("index", 0);
        if (startChapterIndex < 0 || startChapterIndex >= chapters.size()) startChapterIndex = 0;
        currentChapterIndex = startChapterIndex;
        tvTitle.setText(chapters.get(currentChapterIndex).title);

        // 3D 翻页的相机距离
        pageContainer.post(() -> {
            float dist = 12000f * getResources().getDisplayMetrics().density;
            page1.setCameraDistance(dist);
            page2.setCameraDistance(dist);
        });

        btnBack.setOnClickListener(v -> { playClickSound(); finish(); });

        btnMode.setOnClickListener(v -> {
            playClickSound();
            readingMode = isHorizontalMode() ? MODE_VERTICAL : MODE_HORIZONTAL;
            getSharedPreferences(PREFS, MODE_PRIVATE).edit()
                    .putString(KEY_READING_MODE, readingMode).apply();
            applyMode();
        });

        btnExport.setOnClickListener(v -> {
            try {
                playClickSound();
                SaveHelper.exportWithDialog(this, currentChapterTitle(), currentBody());
            } catch (Throwable t) {
                Toast.makeText(this, getString(R.string.saved_error,
                        String.valueOf(t.getMessage())), Toast.LENGTH_LONG).show();
            }
        });

        btnCopy.setOnClickListener(v -> {
            playClickSound();
            String body = currentBody();
            if (body.isEmpty()) {
                Toast.makeText(this, R.string.share_empty, Toast.LENGTH_SHORT).show();
                return;
            }
            setClipboard(currentChapterTitle() + "\n\n" + body);
            Toast.makeText(this, R.string.copied, Toast.LENGTH_SHORT).show();
        });

        applyMode();
    }

    private void setClipboard(String text) {
        ClipboardManager cm = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
        cm.setPrimaryClip(ClipData.newPlainText("chapter", text));
    }

    private String currentChapterTitle() {
        if (currentChapterIndex >= 0 && currentChapterIndex < chapters.size()) {
            String t = chapters.get(currentChapterIndex).title;
            return t == null || t.trim().isEmpty() ? chapterTitle : t;
        }
        return chapterTitle;
    }

    private String currentBody() {
        if (currentChapterIndex >= 0 && currentChapterIndex < chapters.size()) {
            String c = chapters.get(currentChapterIndex).content;
            return c == null ? "" : c;
        }
        return chapterBody == null ? "" : chapterBody;
    }

    private boolean isHorizontalMode() {
        return MODE_HORIZONTAL.equals(readingMode);
    }

    private void applyMode() {
        if (isHorizontalMode()) {
            btnMode.setText(getString(R.string.reading_mode_horizontal));
            page1.setOnScrollChangeListener(null);
            page1.setOnTouchListener((v, e) -> true);
            page2.setOnTouchListener((v, e) -> true);
            pageContainer.post(this::prepareHorizontal);
        } else {
            btnMode.setText(getString(R.string.reading_mode_vertical));
            page1.setOnTouchListener(null);
            page2.setOnTouchListener(null);
            showVerticalBook(currentChapterIndex);
        }
    }

    // ---------------------------------------------------------------------
    // 上下滑模式：整本书连续显示，每章标题居中放大
    // ---------------------------------------------------------------------
    private void showVerticalBook(int focusChapter) {
        if (focusChapter < 0 || focusChapter >= chapters.size()) focusChapter = 0;
        SpannableStringBuilder sb = new SpannableStringBuilder();
        final int[] charOffsets = new int[chapters.size()];
        for (int i = 0; i < chapters.size(); i++) {
            NovelService.Chapter c = chapters.get(i);
            if (i > 0) sb.append("\n\n\n");
            charOffsets[i] = sb.length();
            int start = sb.length();
            String t = c.title == null ? "" : c.title;
            sb.append(t);
            int end = sb.length();
            if (end > start) {
                sb.setSpan(new RelativeSizeSpan(1.7f), start, end, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
                sb.setSpan(new StyleSpan(Typeface.BOLD), start, end, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
                sb.setSpan(new AlignmentSpan.Standard(Layout.Alignment.ALIGN_CENTER),
                        start, end, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
            }
            sb.append("\n\n");
            sb.append(c.content == null ? "" : c.content);
        }

        resetContentStyle(tvContent1);
        tvContent1.setText(sb);
        tvContent1.setVisibility(View.VISIBLE);
        page2.setVisibility(View.GONE);
        page1.setVisibility(View.VISIBLE);
        tvPageHint.setText(R.string.reading_hint_vertical);
        tvPageHint.setVisibility(View.VISIBLE);

        currentChapterIndex = focusChapter;
        tvTitle.setText(chapters.get(focusChapter).title);

        // 章节定位必须用“像素行高”，不能用字符偏移；等排版完成后再计算
        page1.setOnScrollChangeListener(null);
        final int focus = focusChapter;
        tvContent1.getViewTreeObserver().addOnPreDrawListener(
                new android.view.ViewTreeObserver.OnPreDrawListener() {
            @Override
            public boolean onPreDraw() {
                android.view.ViewTreeObserver vto = tvContent1.getViewTreeObserver();
                if (!vto.isAlive()) return true;
                vto.removeOnPreDrawListener(this);
                applyVerticalOffsets(charOffsets, focus);
                return true;
            }
        });
    }

    /** 把每章的字符偏移换算成像素高度，并设置滚动定位与监听。 */
    private void applyVerticalOffsets(int[] charOffsets, int focusChapter) {
        Layout l = tvContent1.getLayout();
        if (l == null) return;
        chapterOffsets = new int[charOffsets.length];
        int padTop = tvContent1.getPaddingTop();
        for (int i = 0; i < charOffsets.length; i++) {
            int safe = Math.min(charOffsets[i], tvContent1.length());
            int line = l.getLineForOffset(safe);
            chapterOffsets[i] = l.getLineTop(line) + padTop;
        }
        if (focusChapter < 0 || focusChapter >= chapterOffsets.length) focusChapter = 0;
        page1.scrollTo(0, Math.max(0, chapterOffsets[focusChapter]));

        final int threshold = (int) (8 * getResources().getDisplayMetrics().density);
        page1.setOnScrollChangeListener((v, x, y, oldX, oldY) -> {
            int idx = 0;
            for (int i = 0; i < chapterOffsets.length; i++) {
                if (chapterOffsets[i] <= y + threshold) idx = i;
            }
            if (idx != currentChapterIndex) {
                currentChapterIndex = idx;
                tvTitle.setText(chapters.get(idx).title);
            }
        });
    }

    private void resetContentStyle(TextView tv) {
        tv.setGravity(Gravity.TOP | Gravity.START);
        tv.setTextSize(CONTENT_SP);
        tv.setTypeface(null, Typeface.NORMAL);
    }

    // ---------------------------------------------------------------------
    // 左右翻模式：整本书分页，每章第一页是大标题
    // ---------------------------------------------------------------------
    private void prepareHorizontal() {
        int w = tvContent1.getWidth() - tvContent1.getPaddingLeft() - tvContent1.getPaddingRight();
        int h = page1.getHeight() - tvContent1.getPaddingTop() - tvContent1.getPaddingBottom();
        if (w <= 0 || h <= 0) {
            return;
        }
        if (!pages.isEmpty() && w == builtWidth && h == builtHeight) {
            showPage(findChapterStartPage(currentChapterIndex));
            return;
        }
        if (paginationLoading) return;
        paginationLoading = true;
        tvPageHint.setText(R.string.reading_loading);
        tvPageHint.setVisibility(View.VISIBLE);

        // 重置文字样式后取画笔，保证分页尺寸一致
        resetContentStyle(tvContent1);
        final TextPaint paint = new TextPaint(tvContent1.getPaint());
        final int width = w;
        final int height = h;
        final float lineExtra = tvContent1.getLineSpacingExtra();
        final float lineMul = tvContent1.getLineSpacingMultiplier();
        final List<NovelService.Chapter> snapshot = new ArrayList<>(chapters);

        new Thread(() -> {
            final List<Page> built = buildPages(snapshot, width, height, paint, lineExtra, lineMul);
            runOnUiThread(() -> {
                if (isFinishing()) return;
                paginationLoading = false;
                pages.clear();
                pages.addAll(built);
                builtWidth = width;
                builtHeight = height;
                showPage(findChapterStartPage(currentChapterIndex));
            });
        }).start();
    }

    private List<Page> buildPages(List<NovelService.Chapter> list, int width, int height,
                                  TextPaint paint, float lineExtra, float lineMul) {
        List<Page> out = new ArrayList<>();
        for (int ci = 0; ci < list.size(); ci++) {
            NovelService.Chapter c = list.get(ci);
            String title = c.title == null || c.title.trim().isEmpty()
                    ? getString(R.string.chapter_prefix, ci + 1) : c.title;
            out.add(new Page(ci, true, title));
            String content = c.content == null ? "" : c.content;
            if (content.trim().isEmpty()) {
                out.add(new Page(ci, false, getString(R.string.chapter_empty)));
                continue;
            }
            try {
                StaticLayout layout = StaticLayout.Builder
                        .obtain(content, 0, content.length(), paint, width)
                        .setLineSpacing(lineExtra, lineMul)
                        .setIncludePad(false)
                        .build();
                int lineCount = layout.getLineCount();
                int startLine = 0;
                while (startLine < lineCount) {
                    int top = layout.getLineTop(startLine);
                    int bottomY = top + height - 1;
                    int lastLine = bottomY >= layout.getHeight()
                            ? lineCount - 1
                            : layout.getLineForVertical(bottomY);
                    if (lastLine < startLine) lastLine = startLine;
                    int start = layout.getLineStart(startLine);
                    int end = layout.getLineEnd(lastLine);
                    if (end <= start) end = Math.min(content.length(), start + 1);
                    out.add(new Page(ci, false, content.substring(start, end)));
                    startLine = lastLine + 1;
                }
            } catch (Throwable ignored) {
                out.add(new Page(ci, false, content));
            }
        }
        return out;
    }

    private int findChapterStartPage(int chapterIndex) {
        for (int i = 0; i < pages.size(); i++) {
            Page p = pages.get(i);
            if (p.chapterIndex == chapterIndex && p.title) return i;
        }
        for (int i = 0; i < pages.size(); i++) {
            if (pages.get(i).chapterIndex >= chapterIndex) return i;
        }
        return 0;
    }

    private void showPage(int index) {
        if (pages.isEmpty()) return;
        if (index < 0) index = 0;
        if (index >= pages.size()) index = pages.size() - 1;
        currentPage = index;
        Page p = pages.get(index);
        currentChapterIndex = p.chapterIndex;
        tvTitle.setText(chapters.get(p.chapterIndex).title);
        applyPage(tvContent1, p);
        page1.setVisibility(View.VISIBLE);
        page2.setVisibility(View.GONE);
        page1.scrollTo(0, 0);
        updatePageHint();
    }

    private void applyPage(TextView tv, Page p) {
        if (p.title) {
            tv.setGravity(Gravity.CENTER);
            tv.setTextSize(TITLE_SP);
            tv.setTypeface(null, Typeface.BOLD);
        } else {
            tv.setGravity(Gravity.TOP | Gravity.START);
            tv.setTextSize(CONTENT_SP);
            tv.setTypeface(null, Typeface.NORMAL);
        }
        tv.setText(p.text);
    }

    private void updatePageHint() {
        if (!isHorizontalMode() || pages.isEmpty()) return;
        tvPageHint.setText(getString(R.string.reading_hint_horizontal,
                currentPage + 1, pages.size()));
        tvPageHint.setVisibility(View.VISIBLE);
        tvPageHint.bringToFront();
    }

    /** 左右翻页：direction = 1 下一页，-1 上一页（跨章节连续）。 */
    private void turnPage(int direction) {
        if (isFlipping || pages.isEmpty()) return;
        int target = currentPage + direction;
        if (target < 0) {
            Toast.makeText(this, R.string.reading_first_page, Toast.LENGTH_SHORT).show();
            return;
        }
        if (target >= pages.size()) {
            Toast.makeText(this, R.string.reading_last_page, Toast.LENGTH_SHORT).show();
            return;
        }
        isFlipping = true;

        final Page targetPage = pages.get(target);
        applyPage(tvContent2, targetPage);
        page2.setVisibility(View.VISIBLE);
        page2.setRotationY(direction > 0 ? 75f : -75f);
        page2.setAlpha(0f);

        page1.animate().rotationY(direction > 0 ? -75f : 75f).alpha(0f)
                .setDuration(280)
                .setInterpolator(new android.view.animation.AccelerateDecelerateInterpolator())
                .withEndAction(() -> {
                    currentPage = target;
                    currentChapterIndex = targetPage.chapterIndex;
                    tvTitle.setText(chapters.get(targetPage.chapterIndex).title);
                    applyPage(tvContent1, targetPage);
                    page1.setRotationY(0f);
                    page1.setAlpha(1f);
                    page1.setVisibility(View.VISIBLE);
                    page1.scrollTo(0, 0);
                    page2.setVisibility(View.GONE);
                    page2.setRotationY(0f);
                    page2.setAlpha(1f);
                    isFlipping = false;
                    updatePageHint();
                })
                .start();

        page2.animate().rotationY(0f).alpha(1f)
                .setDuration(280)
                .setInterpolator(new android.view.animation.DecelerateInterpolator())
                .start();
    }

    /**
     * 在 Activity 层捕获所有触摸（先于 ScrollView），
     * 左右翻模式下识别水平滑动，不影响上下滑模式。
     */
    @Override
    public boolean dispatchTouchEvent(MotionEvent ev) {
        if (isHorizontalMode()) {
            switch (ev.getActionMasked()) {
                case MotionEvent.ACTION_DOWN:
                    downX = ev.getX();
                    downY = ev.getY();
                    break;
                case MotionEvent.ACTION_UP:
                    float dx = ev.getX() - downX;
                    float dy = ev.getY() - downY;
                    if (Math.abs(dx) > SWIPE_THRESHOLD
                            && Math.abs(dx) > Math.abs(dy) * 1.2f) {
                        turnPage(dx > 0 ? -1 : 1);
                    }
                    break;
                default:
                    break;
            }
        }
        return super.dispatchTouchEvent(ev);
    }

    @Override
    protected void onResume() {
        super.onResume();
        ThemeManager.apply(this);
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, android.content.Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        SaveHelper.handleSafResult(this, requestCode, resultCode, data);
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
}
