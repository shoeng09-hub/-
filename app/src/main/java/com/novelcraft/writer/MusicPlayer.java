package com.novelcraft.writer;

import android.Manifest;
import android.content.ContentUris;
import android.content.Context;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.media.AudioAttributes;
import android.media.MediaPlayer;
import android.net.Uri;
import android.os.Build;
import android.provider.MediaStore;

import androidx.core.content.ContextCompat;

import java.io.File;

/**
 * 生成章节时的背景音乐。
 * 默认关闭，开启后循环播放 Download/sucai/河北墨麒麟.mp3。
 */
public final class MusicPlayer {

    public static final String PREF_ENABLED = "generate_music";
    public static final String DEFAULT_PATH =
            "/storage/emulated/0/Download/sucai/河北墨麒麟.mp3";
    private static final String DEFAULT_NAME = "河北墨麒麟.mp3";

    private static MediaPlayer player;

    private MusicPlayer() {
    }

    public static boolean isEnabled(Context context) {
        return context.getSharedPreferences("editor_prefs", Context.MODE_PRIVATE)
                .getBoolean(PREF_ENABLED, false);
    }

    public static String permission() {
        return Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
                ? Manifest.permission.READ_MEDIA_AUDIO
                : Manifest.permission.READ_EXTERNAL_STORAGE;
    }

    public static boolean hasPermission(Context context) {
        return ContextCompat.checkSelfPermission(context, permission())
                == PackageManager.PERMISSION_GRANTED;
    }

    /** 开始循环播放；返回 false 表示未开启、无权限或找不到音乐文件。 */
    public static boolean start(Context context) {
        if (!isEnabled(context)) return false;
        if (player != null) return true;
        Uri uri = findAudioUri(context);
        if (uri == null) return false;

        try {
            MediaPlayer mp = new MediaPlayer();
            mp.setAudioAttributes(new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_MEDIA)
                    .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
                    .build());
            mp.setLooping(true);
            mp.setVolume(0.65f, 0.65f);
            mp.setDataSource(context, uri);
            mp.setOnPreparedListener(p -> {
                if (player == p) {
                    try {
                        p.start();
                    } catch (Throwable ignored) {
                    }
                }
            });
            mp.setOnErrorListener((p, what, extra) -> {
                if (player == p) {
                    player = null;
                }
                try {
                    p.release();
                } catch (Throwable ignored) {
                }
                return true;
            });
            player = mp;
            mp.prepareAsync();
            return true;
        } catch (Throwable t) {
            if (player != null) {
                try {
                    player.release();
                } catch (Throwable ignored) {
                }
                player = null;
            }
            return false;
        }
    }

    public static void stop() {
        MediaPlayer mp = player;
        player = null;
        if (mp == null) return;
        try {
            if (mp.isPlaying()) mp.stop();
        } catch (Throwable ignored) {
        }
        try {
            mp.release();
        } catch (Throwable ignored) {
        }
    }

    private static Uri findAudioUri(Context context) {
        String[] projection = {MediaStore.Audio.Media._ID};
        String selection = MediaStore.Audio.Media.DISPLAY_NAME + "=?";
        String[] args = {DEFAULT_NAME};
        Cursor cursor = null;
        try {
            cursor = context.getContentResolver().query(
                    MediaStore.Audio.Media.EXTERNAL_CONTENT_URI,
                    projection, selection, args, null);
            if (cursor != null && cursor.moveToFirst()) {
                long id = cursor.getLong(0);
                return ContentUris.withAppendedId(
                        MediaStore.Audio.Media.EXTERNAL_CONTENT_URI, id);
            }
        } catch (Throwable ignored) {
        } finally {
            if (cursor != null) cursor.close();
        }
        // 部分设备/旧系统没有把文件写入 MediaStore，直接按路径再试一次。
        try {
            File file = new File(DEFAULT_PATH);
            if (file.exists() && file.isFile()) {
                return Uri.fromFile(file);
            }
        } catch (Throwable ignored) {
        }
        return null;
    }
}
