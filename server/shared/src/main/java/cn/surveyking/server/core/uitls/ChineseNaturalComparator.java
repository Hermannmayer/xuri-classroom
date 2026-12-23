// 中文与数字混合自然排序比较器（支持第一章/第二章/第十章、第2讲/第10讲及上/中/下序次）。
package cn.surveyking.server.core.uitls;

import java.text.Collator;
import java.util.Comparator;
import java.util.Locale;

public final class ChineseNaturalComparator implements Comparator<String> {

	public static final ChineseNaturalComparator INSTANCE = new ChineseNaturalComparator();

	private static final Collator ZH_COLLATOR = Collator.getInstance(Locale.CHINA);

	private static final String CN_DIGITS = "零〇一二两三四五六七八九十百千";

	private ChineseNaturalComparator() {
	}

	/** 比较两个字符串，连续阿拉伯数字或中文数字按数值大小比较，其余文本按中文拼音序比较。 */
	@Override
	public int compare(String a, String b) {
		if (a == b) {
			return 0;
		}
		if (a == null) {
			return -1;
		}
		if (b == null) {
			return 1;
		}
		int i = 0;
		int j = 0;
		int lenA = a.length();
		int lenB = b.length();
		while (i < lenA && j < lenB) {
			char ca = a.charAt(i);
			char cb = b.charAt(j);
			boolean aAsciiNum = isAsciiDigit(ca);
			boolean bAsciiNum = isAsciiDigit(cb);
			boolean aCnNum = !aAsciiNum && isChineseNumChar(ca);
			boolean bCnNum = !bAsciiNum && isChineseNumChar(cb);
			if ((aAsciiNum || aCnNum) && (bAsciiNum || bCnNum)) {
				int endA = aAsciiNum ? scanAsciiDigits(a, i) : scanCnDigits(a, i);
				int endB = bAsciiNum ? scanAsciiDigits(b, j) : scanCnDigits(b, j);
				long valA = aAsciiNum ? parseAsciiNumber(a, i, endA) : parseChineseNumber(a, i, endA);
				long valB = bAsciiNum ? parseAsciiNumber(b, j, endB) : parseChineseNumber(b, j, endB);
				if (valA != valB) {
					return Long.compare(valA, valB);
				}
				int segLenDiff = Integer.compare(endA - i, endB - j);
				if (aAsciiNum && bAsciiNum && segLenDiff != 0) {
					return segLenDiff;
				}
				i = endA;
				j = endB;
				continue;
			}
			int partOrderA = partRank(ca);
			int partOrderB = partRank(cb);
			if (partOrderA > 0 && partOrderB > 0 && partOrderA != partOrderB) {
				return Integer.compare(partOrderA, partOrderB);
			}
			if (ca == cb) {
				i++;
				j++;
				continue;
			}
			int cmp = ZH_COLLATOR.compare(String.valueOf(ca), String.valueOf(cb));
			if (cmp != 0) {
				return cmp;
			}
			cmp = Character.compare(Character.toLowerCase(ca), Character.toLowerCase(cb));
			if (cmp != 0) {
				return cmp;
			}
			i++;
			j++;
		}
		return Integer.compare(lenA - i, lenB - j);
	}

	private static boolean isAsciiDigit(char c) {
		return c >= '0' && c <= '9';
	}

	private static boolean isChineseNumChar(char c) {
		return CN_DIGITS.indexOf(c) >= 0;
	}

	private static int scanAsciiDigits(String s, int start) {
		int p = start;
		while (p < s.length() && isAsciiDigit(s.charAt(p))) {
			p++;
		}
		return p;
	}

	private static int scanCnDigits(String s, int start) {
		int p = start;
		while (p < s.length() && isChineseNumChar(s.charAt(p))) {
			p++;
		}
		return p;
	}

	private static long parseAsciiNumber(String s, int start, int end) {
		long val = 0;
		for (int p = start; p < end; p++) {
			if (val > 1_000_000_000_000L) {
				break;
			}
			val = val * 10 + (s.charAt(p) - '0');
		}
		return val;
	}

	private static long parseChineseNumber(String s, int start, int end) {
		long total = 0;
		long section = 0;
		long num = 0;
		boolean hasUnit = false;
		for (int p = start; p < end; p++) {
			char c = s.charAt(p);
			int digit = cnDigitValue(c);
			if (digit >= 0) {
				num = digit;
			}
			else if (c == '十' || c == '百' || c == '千') {
				hasUnit = true;
				long unit = c == '十' ? 10 : (c == '百' ? 100 : 1000);
				section += (num == 0 ? 1 : num) * unit;
				num = 0;
			}
		}
		if (!hasUnit && end - start > 1) {
			long val = 0;
			for (int p = start; p < end; p++) {
				int digit = cnDigitValue(s.charAt(p));
				if (digit >= 0) {
					val = val * 10 + digit;
				}
			}
			return val;
		}
		total = section + num;
		return total;
	}

	private static int cnDigitValue(char c) {
		return switch (c) {
			case '零', '〇' -> 0;
			case '一' -> 1;
			case '二', '两' -> 2;
			case '三' -> 3;
			case '四' -> 4;
			case '五' -> 5;
			case '六' -> 6;
			case '七' -> 7;
			case '八' -> 8;
			case '九' -> 9;
			default -> -1;
		};
	}

	private static int partRank(char c) {
		return switch (c) {
			case '上', '前', '甲' -> 1;
			case '中', '乙' -> 2;
			case '下', '后', '丙' -> 3;
			default -> 0;
		};
	}

}
