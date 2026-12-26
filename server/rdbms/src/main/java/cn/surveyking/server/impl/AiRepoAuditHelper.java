// AI 题库体检纯文本归一、标签清洗、难度映射与编辑距离相似度辅助工具。
package cn.surveyking.server.impl;

import cn.surveyking.server.core.exception.ErrorCodeException;
import cn.surveyking.server.core.uitls.SchemaHelper;
import org.springframework.util.CollectionUtils;
import org.springframework.util.StringUtils;
import tools.jackson.databind.JsonNode;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

final class AiRepoAuditHelper {

	static final String DIFFICULTY_EASY = "easy";
	static final String DIFFICULTY_MEDIUM = "medium";
	static final String DIFFICULTY_HARD = "hard";
	static final int MAX_TAG_COUNT = 8;
	static final int MAX_TAG_CHARS = 24;
	static final int MIN_DUP_TITLE = 8;
	static final int MAX_DUP_COMPARE_CHARS = 180;

	private AiRepoAuditHelper() {
	}

	static String toColumnDifficulty(String value) {
		String difficulty = normalizeDifficulty(value);
		if (difficulty == null) return null;
		if (DIFFICULTY_EASY.equals(difficulty)) return "易";
		if (DIFFICULTY_HARD.equals(difficulty)) return "难";
		return "中";
	}

	static String normalizeDifficulty(String value) {
		if (!StringUtils.hasText(value)) return null;
		String text = value.trim().toLowerCase(Locale.ROOT);
		return switch (text) {
			case "easy", "简单", "易", "低" -> DIFFICULTY_EASY;
			case "medium", "中等", "中", "一般" -> DIFFICULTY_MEDIUM;
			case "hard", "较难", "难", "高" -> DIFFICULTY_HARD;
			default -> null;
		};
	}

	static String normalizeSuggestion(String value) {
		return value != null && "merge".equals(value.trim().toLowerCase(Locale.ROOT)) ? "merge" : "review";
	}

	static List<String> cleanTags(List<String> tags) {
		if (CollectionUtils.isEmpty(tags)) return null;
		List<String> cleaned = new ArrayList<>();
		for (String tag : tags) {
			if (!StringUtils.hasText(tag)) continue;
			String value = tag.trim();
			if (value.length() > MAX_TAG_CHARS) value = value.substring(0, MAX_TAG_CHARS);
			if (!cleaned.contains(value)) cleaned.add(value);
			if (cleaned.size() >= MAX_TAG_COUNT) break;
		}
		return cleaned.isEmpty() ? null : cleaned;
	}

	static List<String> readTags(JsonNode node) {
		if (node == null || !node.isArray()) return null;
		List<String> tags = new ArrayList<>();
		for (JsonNode item : node) {
			String value = item.isNull() ? "" : item.asText("");
			if (!StringUtils.hasText(value)) continue;
			String tag = value.trim();
			if (tag.length() > MAX_TAG_CHARS) tag = tag.substring(0, MAX_TAG_CHARS);
			if (!tags.contains(tag)) tags.add(tag);
			if (tags.size() >= MAX_TAG_COUNT) break;
		}
		return tags.isEmpty() ? null : tags;
	}

	static String text(JsonNode node, String field) {
		if (node == null) return null;
		JsonNode value = node.path(field);
		if (value.isMissingNode() || value.isNull()) return null;
		String text = value.asText(null);
		return StringUtils.hasText(text) ? text.trim() : null;
	}

	static String trimToNull(String value) {
		return StringUtils.hasText(value) ? value.trim() : null;
	}

	static String truncate(String text, int max) {
		if (!StringUtils.hasText(text)) return null;
		String value = text.trim();
		if (value.length() <= max) return value;
		return value.substring(0, Math.max(0, max - 1)) + "…";
	}

	static double clamp(double value, double min, double max) {
		return Math.max(min, Math.min(max, value));
	}

	static double round2(double value) {
		return Math.round(value * 100D) / 100D;
	}

	static String normalize(String title) {
		String plain = SchemaHelper.trimHtmlTag(title == null ? "" : title).toLowerCase(Locale.ROOT);
		StringBuilder text = new StringBuilder(plain.length());
		for (int index = 0; index < plain.length(); index++) {
			char ch = plain.charAt(index);
			if (Character.isLetterOrDigit(ch)) text.append(ch);
		}
		return text.length() > MAX_DUP_COMPARE_CHARS ? text.substring(0, MAX_DUP_COMPARE_CHARS) : text.toString();
	}

	static double literalSimilarity(String a, String b) {
		if (a.equals(b)) return 1D;
		String shorter = a.length() <= b.length() ? a : b;
		String longer = a.length() <= b.length() ? b : a;
		if (shorter.length() >= MIN_DUP_TITLE && longer.contains(shorter)
				&& shorter.length() * 2 >= longer.length()) {
			return (double) shorter.length() / longer.length();
		}
		int allowed = Math.max(2, Math.max(a.length(), b.length()) / 8);
		if (Math.abs(a.length() - b.length()) > allowed) return 0D;
		int distance = editDistance(a, b, allowed);
		return distance < 0 ? 0D : 1D - (double) distance / Math.max(a.length(), b.length());
	}

	static int editDistance(String a, String b, int limit) {
		int rows = a.length();
		int columns = b.length();
		int[] previous = new int[columns + 1];
		int[] current = new int[columns + 1];
		for (int column = 0; column <= columns; column++) previous[column] = column;
		for (int row = 1; row <= rows; row++) {
			current[0] = row;
			int rowMin = current[0];
			for (int column = 1; column <= columns; column++) {
				int cost = a.charAt(row - 1) == b.charAt(column - 1) ? 0 : 1;
				current[column] = Math.min(Math.min(current[column - 1] + 1, previous[column] + 1),
						previous[column - 1] + cost);
				rowMin = Math.min(rowMin, current[column]);
			}
			if (rowMin > limit) return -1;
			int[] swap = previous;
			previous = current;
			current = swap;
		}
		return previous[columns];
	}

	static String pairKey(String left, String right) {
		return left.compareTo(right) <= 0 ? left + "|" + right : right + "|" + left;
	}

	static boolean isQuotaExceeded(ErrorCodeException e) {
		String message = e.getMessage();
		return message != null && message.contains("上限");
	}

}
