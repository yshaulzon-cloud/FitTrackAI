'use strict';
// Chinese is written without spaces, so the free-text reader (utils/foodText.js) cuts it into words with the
// food names and the lexicon words themselves (data/lexicon/zh.js): forward maximum matching, longest known
// word first. No service, no model: the dictionary is the food database plus the pack, so a word the reader
// does not know stays one unknown piece (and is reported as "not understood"), it is never guessed.
//
//   "我今天吃了三个鸡蛋和半杯牛奶"  ->  我 今天 吃 了 3 个 鸡蛋 和 半 杯 牛奶
//
// Two rules that matter for food:
//   - numerals ("三", "十二", "一百二十") are written as digits, so "三文鱼" (salmon) is still a food (it is a
//     dictionary word, found first) and "三个" is 3 pieces;
//   - a one-character food name (茶 tea, 水 water, 肉 meat) counts only when its neighbours are known words:
//     inside an unknown compound ("鱼香肉丝") it is part of that word, not a second food.
const HAN_DIGIT = { 零: 0, 〇: 0, 一: 1, 二: 2, 两: 2, 兩: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
const NUMERALS = new Set([...Object.keys(HAN_DIGIT), '十', '百']);

function hanNumber(s) {
  if (!/[十百]/.test(s)) return [...s].map((c) => HAN_DIGIT[c]).join('');
  let total = 0; let cur = 0;
  for (const c of s) {
    if (HAN_DIGIT[c] !== undefined) cur = HAN_DIGIT[c];
    else if (c === '十') { total += (cur || 1) * 10; cur = 0; } else { total += (cur || 1) * 100; cur = 0; }
  }
  return String(total + cur);
}

// words: the dictionary (food-name words and lexicon words that contain Han letters); foodChars: those one-character
// words that are food names (they are the ones that need known neighbours)
function createSegmenter(words, foodChars) {
  const dict = new Set(words);
  for (const n of NUMERALS) dict.add(n);
  let maxLen = 1;
  for (const w of dict) if ([...w].length > maxLen) maxLen = [...w].length;
  const single = new Set(foodChars);

  return function segment(token) {
    const chars = [...token];
    const parts = [];
    let i = 0;
    while (i < chars.length) {
      let hit = null;
      for (let len = Math.min(maxLen, chars.length - i); len >= 1; len--) {
        const w = chars.slice(i, i + len).join('');
        if (dict.has(w)) { hit = w; break; }
      }
      if (hit) { parts.push({ w: hit, known: true }); i += [...hit].length; } else { parts.push({ w: chars[i], known: false }); i++; }
    }
    for (let changed = true; changed;) {
      changed = false;
      for (let k = 0; k < parts.length; k++) {
        const p = parts[k];
        if (!p.known || !single.has(p.w)) continue;
        if ((k > 0 && !parts[k - 1].known) || (k < parts.length - 1 && !parts[k + 1].known)) { p.known = false; changed = true; }
      }
    }
    const out = [];
    let run = '';
    let num = '';
    const flushNum = () => { if (num) { out.push(hanNumber(num)); num = ''; } };
    const flushRun = () => { if (run) { out.push(run); run = ''; } };
    for (const p of parts) {
      if (!p.known) { flushNum(); run += p.w; continue; }
      flushRun();
      if (NUMERALS.has(p.w)) num += p.w; else { flushNum(); out.push(p.w); }
    }
    flushNum(); flushRun();
    return out;
  };
}

module.exports = { createSegmenter, hanNumber, NUMERALS };
