package com.novelcraft.writer;

import android.content.Context;
import android.media.AudioAttributes;
import android.media.MediaPlayer;
import android.media.SoundPool;

/** 全局点击音效：SoundPool 延迟低、可重复快速点击，加载失败时退回 MediaPlayer。 */
public final class Sound {

    private static SoundPool pool;
    private static int clickId;
    private static boolean clickLoaded;

    private Sound() {
    }

    public static void init(Context context) {
        if (pool != null || context == null) return;
        try {
            AudioAttributes attrs = new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_ASSISTANCE_SONIFICATION)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                    .build();
            pool = new SoundPool.Builder()
                    .setMaxStreams(4)
                    .setAudioAttributes(attrs)
                    .build();
            clickId = pool.load(context.getApplicationContext(), R.raw.click_sound, 1);
            pool.setOnLoadCompleteListener((p, id, status) ->
                    clickLoaded = (id == clickId && status == 0));
        } catch (Throwable ignored) {
        }
    }

    public static void click(Context context) {
        if (context == null) return;
        try {
            init(context);
            if (pool != null && clickLoaded) {
                pool.play(clickId, 0.9f, 0.9f, 1, 0, 1f);
                return;
            }
            MediaPlayer mp = MediaPlayer.create(context.getApplicationContext(), R.raw.click_sound);
            if (mp != null) {
                mp.setOnCompletionListener(MediaPlayer::release);
                mp.start();
            }
        } catch (Throwable ignored) {
        }
    }
}
