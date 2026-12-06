package com.novelcraft.writer;

import java.util.ArrayList;
import java.util.List;

/**
 * 违禁词检测：只保留“黄、赌、毒”三类。
 *
 * 战争、军火、爆炸、血腥、暴力等剧情描写不再拦截，
 * 避免正常军旅/战争题材被误判。
 */
public class ContentFilter {

    private static final String[] PORNOGRAPHY = {
            "色情", "淫秽", "淫乱", "淫荡", "淫欲", "奸淫", "嫖娼", "卖淫",
            "强奸", "轮奸", "迷奸", "性奴", "裸体", "露点", "情色", "乱伦",
            "口交", "肛交", "自慰", "做爱", "性交", "肉棒", "阴道", "阴茎",
            "乳头", "援交", "约炮", "一夜情", "性行为", "黄文", "成人视频",
            "色情网站", "黄色网站",
    };

    private static final String[] GAMBLING = {
            "赌博", "赌场", "赌资", "赌局", "赌球", "赌马", "博彩", "六合彩",
            "老虎机", "百家乐", "梭哈", "下注", "押注", "网络赌博",
            "开设赌场", "聚众赌博",
    };

    private static final String[] DRUGS = {
            "毒品", "贩毒", "制毒", "吸毒", "冰毒", "海洛因", "可卡因",
            "大麻", "摇头丸", "K粉", "氯胺酮", "罂粟", "毒枭", "毒瘾",
    };

    private static final String[][] GROUPS = {PORNOGRAPHY, GAMBLING, DRUGS};

    /** 返回命中的违禁词（去重）。 */
    public static List<String> check(String text) {
        List<String> hits = new ArrayList<>();
        if (text == null || text.isEmpty()) return hits;
        for (String[] group : GROUPS) {
            for (String w : group) {
                if (w != null && !w.isEmpty() && text.contains(w) && !hits.contains(w)) {
                    hits.add(w);
                }
            }
        }
        return hits;
    }

    public static boolean isClean(String text) {
        return check(text).isEmpty();
    }
}
