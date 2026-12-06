package com.novelcraft.writer;

import android.app.Activity;
import android.app.ProgressDialog;
import android.content.Intent;
import android.widget.Toast;

import com.example.liquidglass.LiquidGlassButton;
import com.novelcraft.writer.NovelService.NovelCallback;
import com.novelcraft.writer.NovelService.Params;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/**
 * 文章列表里的“世界地图”入口：
 * - 已有 world.json 且正文没有超过标记章节：直接打开；
 * - 正文超过标记章节：保留原地形，只增量补充新事件；
 * - 点“重新生成”：彻底重新生成地形和事件。
 */
public final class WorldMapLauncher {

    private final Activity activity;
    private final NovelService service;
    private ProgressDialog progress;

    public WorldMapLauncher(Activity activity, NovelService service) {
        this.activity = activity;
        this.service = service;
    }

    public static void updateButton(LiquidGlassButton button, File novelDir) {
        if (button == null) return;
        if (novelDir == null) {
            button.setText(button.getContext().getString(R.string.world_map_generate));
            return;
        }
        String json = SaveHelper.getWorld(novelDir);
        if (!isValidWorld(json)) {
            button.setText(button.getContext().getString(R.string.world_map_generate));
            return;
        }
        int current = SaveHelper.chapterCount(novelDir);
        int through = SaveHelper.getWorldThroughChapter(novelDir);
        if (current > through) {
            button.setText(button.getContext().getString(R.string.world_map_update, current));
        } else if (through > 0) {
            button.setText(button.getContext().getString(R.string.world_map_entry_chapter, through));
        } else {
            button.setText(button.getContext().getString(R.string.world_map_entry));
        }
    }

    /** 打开地图；正文新增章节时保留原地形并增量更新事件。 */
    public void openOrGenerate(File novelDir, String title, String genre, String style,
                               String heroName, String mainContent, String outline,
                               Runnable onChanged) {
        final int currentChapters = novelDir == null ? 0 : SaveHelper.chapterCount(novelDir);
        String existingJson = null;
        if (novelDir != null && SaveHelper.hasWorld(novelDir)) {
            String json = SaveHelper.getWorld(novelDir);
            if (isValidWorld(json)) {
                int through = SaveHelper.getWorldThroughChapter(novelDir);
                // 地图已经覆盖到当前正文：直接打开，不重新生成。
                if (currentChapters <= through) {
                    openWorld(novelDir, title, json);
                    return;
                }
                // 正文已经超过地图标记的章节：保留原地形，只增量更新。
                existingJson = json;
            }
        }
        if (!ensureApiKey()) return;
        generateWorld(novelDir, title, genre, style, heroName, mainContent, outline,
                onChanged, currentChapters, existingJson, existingJson != null, false);
    }

    /**
     * 手动重新生成：保留原地形，只按当前正文重新整理地点和事件。
     * 之前这里的做法是连地形一起换，AI 返回异常参数时会出现地形“爆炸”。
     */
    public void regenerate(File novelDir, String title, String genre, String style,
                           String heroName, String mainContent, String outline,
                           Runnable onChanged) {
        final int currentChapters = novelDir == null ? 0 : SaveHelper.chapterCount(novelDir);
        String existingJson = null;
        if (novelDir != null && SaveHelper.hasWorld(novelDir)) {
            String json = SaveHelper.getWorld(novelDir);
            if (isValidWorld(json)) existingJson = json;
        }
        if (!ensureApiKey()) return;
        generateWorld(novelDir, title, genre, style, heroName, mainContent, outline,
                onChanged, currentChapters, existingJson, false, true);
    }

    private boolean ensureApiKey() {
        if (service != null && service.hasValidApiKey()) return true;
        Dialogs.builder(activity)
                .setTitle(R.string.api_key_needed_title)
                .setMessage(R.string.api_key_needed_msg)
                .setPositiveButton(R.string.go_settings, (d, w) ->
                        activity.startActivity(new Intent(activity, SettingsActivity.class)))
                .setNegativeButton(R.string.btn_cancel, null)
                .show();
        return false;
    }

    private void generateWorld(File novelDir, String title, String genre, String style,
                               String heroName, String mainContent, String outline,
                               Runnable onChanged, final int currentChapters,
                               final String baseWorld, final boolean incremental,
                               final boolean regenerating) {
        showProgress(incremental ? R.string.world_map_updating
                : (regenerating ? R.string.world_map_regenerating : R.string.world_map_generating));
        Params p = new Params();
        p.title = title == null ? "" : title;
        p.genre = genre == null ? "" : genre;
        p.style = style == null ? "" : style;
        p.heroName = heroName == null ? "" : heroName;
        p.mainContent = mainContent == null ? "" : mainContent;
        p.outline = outline == null ? "" : outline;
        p.existingChapterCount = currentChapters;
        if (novelDir != null) {
            p.previousStory = SaveHelper.novelContent(novelDir);
            if (p.heroName.trim().isEmpty()) p.heroName = SaveHelper.getHeroName(novelDir);
        }

        service.generateWorld(p, new NovelCallback() {
            @Override
            public void onStatus(String status) {
            }

            @Override
            public void onContent(String fullText, boolean done) {
                if (!done || activity.isFinishing()) return;
                dismissProgress();
                try {
                    String json = normalizeWorldJson(fullText);
                    // 更新和手动重新生成都保留原地形；增量更新还会保留旧事件。
                    if (baseWorld != null) json = mergeWorldJson(baseWorld, json, incremental);
                    File dir = SaveHelper.saveWorld(activity, title, novelDir, json, currentChapters);
                    if (onChanged != null) onChanged.run();
                    if (incremental) {
                        Toast.makeText(activity,
                                activity.getString(R.string.world_map_updated, currentChapters),
                                Toast.LENGTH_SHORT).show();
                    } else if (regenerating) {
                        Toast.makeText(activity, R.string.world_map_regenerated,
                                Toast.LENGTH_SHORT).show();
                    }
                    // 重新读取带 throughChapter 标记的版本，地图顶部才能显示“截至第几章”。
                    String saved = SaveHelper.getWorld(dir);
                    openWorld(dir, title, saved.trim().isEmpty() ? json : saved);
                } catch (Exception e) {
                    Toast.makeText(activity,
                            activity.getString(R.string.world_map_generate_failed,
                                    String.valueOf(e.getMessage())),
                            Toast.LENGTH_LONG).show();
                }
            }

            @Override
            public void onError(String error) {
                if (activity.isFinishing()) return;
                dismissProgress();
                Toast.makeText(activity,
                        activity.getString(R.string.world_map_generate_failed, error),
                        Toast.LENGTH_LONG).show();
            }
        });
    }

    private void openWorld(File novelDir, String title, String json) {
        Intent it = new Intent(activity, WorldMapActivity.class);
        it.putExtra("title", title == null ? "" : title);
        String dirPath = novelDir == null ? "" : novelDir.getAbsolutePath();
        it.putExtra("dir", dirPath);
        // 长篇正文和世界 JSON 可能超过 Binder 限制，优先让地图页自己从目录读取。
        if (dirPath.isEmpty()) {
            it.putExtra("world_json", json);
        }
        try {
            activity.startActivity(it);
        } catch (Exception e) {
            Toast.makeText(activity,
                    activity.getString(R.string.world_map_open_failed,
                            String.valueOf(e.getMessage())),
                    Toast.LENGTH_LONG).show();
        }
    }

    private static boolean isValidWorld(String json) {
        if (json == null || json.trim().isEmpty()) return false;
        try {
            JSONObject obj = new JSONObject(json);
            return obj.has("events");
        } catch (Exception e) {
            return false;
        }
    }

    /**
     * 保留原地形参数和世界名。
     * incremental=true 时连旧事件也保留，只补新事件；false 时用新事件替换旧事件。
     */
    private static String mergeWorldJson(String oldJson, String newJson,
                                         boolean includeOldEvents) throws Exception {
        JSONObject oldWorld = new JSONObject(oldJson);
        JSONObject fresh = new JSONObject(newJson);

        String[] terrainKeys = {
                "seed", "terrainType", "width", "depth", "segments",
                "heightScale", "baseHeight", "waterLevel"
        };
        for (String key : terrainKeys) {
            if (oldWorld.has(key)) fresh.put(key, oldWorld.get(key));
        }
        if (oldWorld.has("terrain")) fresh.put("terrain", oldWorld.get("terrain"));
        String oldName = oldWorld.optString("worldName", "").trim();
        if (!oldName.isEmpty()) fresh.put("worldName", oldName);

        JSONArray oldEvents = oldWorld.optJSONArray("events");
        JSONArray newEvents = fresh.optJSONArray("events");
        List<JSONObject> merged = new ArrayList<>();
        Set<String> ids = new HashSet<>();

        if (includeOldEvents && oldEvents != null) {
            for (int i = 0; i < oldEvents.length(); i++) {
                JSONObject event = oldEvents.optJSONObject(i);
                if (event == null) continue;
                merged.add(event);
                String id = event.optString("id", "").trim();
                if (!id.isEmpty()) ids.add(id);
            }
        }

        if (newEvents != null) {
            int nextId = 1;
            for (int i = 0; i < newEvents.length(); i++) {
                JSONObject event = newEvents.optJSONObject(i);
                if (event == null) continue;
                String key = eventKey(event);
                JSONObject existing = findEvent(merged, key);
                if (existing != null) {
                    mergeHouseOwners(existing, event);
                    continue;
                }
                String id = event.optString("id", "").trim();
                if (id.isEmpty() || ids.contains(id)) {
                    do {
                        id = "evt-" + String.format(Locale.US, "%03d", nextId++);
                    } while (ids.contains(id));
                    event.put("id", id);
                }
                ids.add(id);
                merged.add(event);
            }
        }

        // 新事件为空时回退到旧事件，避免重新生成后地图变成空白。
        if (merged.isEmpty() && oldEvents != null) {
            for (int i = 0; i < oldEvents.length(); i++) {
                JSONObject event = oldEvents.optJSONObject(i);
                if (event != null) merged.add(event);
            }
        }

        merged.sort(Comparator.comparingInt(e -> Math.max(0, e.optInt("time", 0))));
        JSONArray outEvents = new JSONArray();
        for (JSONObject event : merged) outEvents.put(event);
        fresh.put("events", outEvents);
        return TextSanitizer.cleanJson(fresh.toString());
    }

    private static JSONObject findEvent(List<JSONObject> events, String key) {
        if (key == null || key.isEmpty()) return null;
        for (JSONObject event : events) {
            if (key.equals(eventKey(event))) return event;
        }
        return null;
    }

    private static String eventKey(JSONObject event) {
        String title = event.optString("title", "").trim().toLowerCase(Locale.US);
        String place = event.optString("placeName", "").trim().toLowerCase(Locale.US);
        if (title.isEmpty() && place.isEmpty()) {
            String id = event.optString("id", "").trim();
            return id.isEmpty() ? "" : "id:" + id;
        }
        return title + "|" + place;
    }

    private static void mergeHouseOwners(JSONObject target, JSONObject source) throws Exception {
        JSONArray incoming = source.optJSONArray("houseOwners");
        if (incoming == null || incoming.length() == 0) return;
        JSONArray owners = target.optJSONArray("houseOwners");
        if (owners == null) owners = new JSONArray();
        Set<String> seen = new HashSet<>();
        for (int i = 0; i < owners.length(); i++) {
            String owner = owners.optString(i, "").trim();
            if (!owner.isEmpty()) seen.add(owner);
        }
        for (int i = 0; i < incoming.length(); i++) {
            String owner = incoming.optString(i, "").trim();
            if (!owner.isEmpty() && seen.add(owner)) owners.put(owner);
        }
        target.put("houseOwners", owners);
    }

    private String normalizeWorldJson(String text) throws Exception {
        if (text == null) throw new Exception("AI 返回为空");
        String s = TextSanitizer.clean(text).trim();
        s = s.replaceFirst("^```(?:json)?\\s*", "").replaceFirst("\\s*```$", "");
        int start = s.indexOf('{');
        int end = s.lastIndexOf('}');
        if (start < 0 || end <= start) throw new Exception("AI 没有返回 JSON");
        JSONObject obj = new JSONObject(s.substring(start, end + 1));
        if (!obj.has("events")) throw new Exception("世界 JSON 缺少 events");
        if (!obj.has("terrainType")) obj.put("terrainType", "plains");
        JSONArray events = obj.optJSONArray("events");
        if (events != null) {
            for (int i = 0; i < events.length(); i++) {
                JSONObject event = events.optJSONObject(i);
                if (event == null) continue;
                clampNumber(event, "x", 0, -100, 100);
                clampNumber(event, "z", 0, -100, 100);
                int time = event.optInt("time", 0);
                event.put("time", Math.max(0, Math.min(9999, time)));
            }
        }
        return TextSanitizer.cleanJson(obj.toString());
    }

    private static void clampNumber(JSONObject obj, String key, double fallback,
                                    double min, double max) throws Exception {
        double value = obj.optDouble(key, fallback);
        if (Double.isNaN(value) || Double.isInfinite(value)) value = fallback;
        obj.put(key, Math.max(min, Math.min(max, value)));
    }

    private void showProgress(int messageRes) {
        dismissProgress();
        if (activity.isFinishing()) return;
        progress = new ProgressDialog(activity);
        progress.setMessage(activity.getString(messageRes));
        progress.setCancelable(false);
        progress.setCanceledOnTouchOutside(false);
        progress.show();
    }

    private void dismissProgress() {
        if (progress != null) {
            try {
                progress.dismiss();
            } catch (Exception ignored) {
            }
            progress = null;
        }
    }
}
