package com.novelcraft.writer;

import org.json.JSONArray;
import org.json.JSONObject;

import java.nio.ByteBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.Charset;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.List;

/**
 * 统一文本解码与清洗：
 * - 严格 UTF-8 失败时回退 GB18030；
 * - 去掉 U+FFFD（�）、BOM 和不可见控制字符；
 * - 避免 AI/导入 TXT 把“未知字符”带进正文、世界名和事件名。
 */
public final class TextSanitizer {

    private TextSanitizer() {
    }

    public static String decode(byte[] data) {
        if (data == null || data.length == 0) return "";
        String text;
        try {
            text = StandardCharsets.UTF_8.newDecoder()
                    .onMalformedInput(CodingErrorAction.REPORT)
                    .onUnmappableCharacter(CodingErrorAction.REPORT)
                    .decode(ByteBuffer.wrap(data))
                    .toString();
        } catch (CharacterCodingException e) {
            text = new String(data, Charset.forName("GB18030"));
        }
        return clean(text);
    }

    public static String clean(String value) {
        if (value == null || value.isEmpty()) return value == null ? "" : value;
        StringBuilder out = new StringBuilder(value.length());
        boolean changed = false;
        for (int i = 0; i < value.length(); i++) {
            char c = value.charAt(i);
            if (c == '\uFFFD' || c == '\uFEFF' || c == '\u0000') {
                changed = true;
                continue;
            }
            // 保留换行、制表符和正常可见字符，过滤其余控制字符。
            if (c < 0x20 && c != '\n' && c != '\r' && c != '\t') {
                changed = true;
                continue;
            }
            out.append(c);
        }
        return changed ? out.toString() : value;
    }

    public static boolean isBroken(String value) {
        return value != null && value.indexOf('\uFFFD') >= 0;
    }

    /** 清洗 JSON 里所有字符串值（世界名、地名、事件简介、房屋主人等）。 */
    public static String cleanJson(String json) {
        if (json == null || json.trim().isEmpty()) return "";
        String cleaned = clean(json);
        try {
            Object parsed = new org.json.JSONTokener(cleaned).nextValue();
            if (parsed instanceof JSONObject) {
                scrub((JSONObject) parsed);
                return ((JSONObject) parsed).toString();
            }
            if (parsed instanceof JSONArray) {
                scrub((JSONArray) parsed);
                return ((JSONArray) parsed).toString();
            }
        } catch (Exception ignored) {
            // 不是合法 JSON 时至少保证 U+FFFD 已被去掉。
        }
        return cleaned;
    }

    private static void scrub(JSONObject obj) throws Exception {
        List<String> keys = new ArrayList<>();
        Iterator<String> it = obj.keys();
        while (it.hasNext()) keys.add(it.next());
        for (String key : keys) {
            Object value = obj.opt(key);
            if (value instanceof String) {
                obj.put(key, clean((String) value));
            } else if (value instanceof JSONObject) {
                scrub((JSONObject) value);
            } else if (value instanceof JSONArray) {
                scrub((JSONArray) value);
            }
        }
    }

    private static void scrub(JSONArray arr) throws Exception {
        for (int i = 0; i < arr.length(); i++) {
            Object value = arr.opt(i);
            if (value instanceof String) {
                arr.put(i, clean((String) value));
            } else if (value instanceof JSONObject) {
                scrub((JSONObject) value);
            } else if (value instanceof JSONArray) {
                scrub((JSONArray) value);
            }
        }
    }
}
