// 首页看板统计纯数值、时间转换与窗口解析辅助工具。
package cn.surveyking.server.impl;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import lombok.extern.slf4j.Slf4j;
import org.springframework.util.StringUtils;

import java.time.LocalDate;
import java.time.ZoneId;
import java.util.Collections;
import java.util.Date;
import java.util.List;
import java.util.Map;

@Slf4j
final class DashboardStatsSupport {

	private static final int DEFAULT_DAYS = 14;

	private static final int MAX_DAYS = 90;

	private DashboardStatsSupport() {
	}

	static Map<String, Object> firstRow(List<Map<String, Object>> rows) {
		if (rows == null || rows.isEmpty() || rows.get(0) == null) {
			return Collections.emptyMap();
		}
		return rows.get(0);
	}

	static int normalizeDays(int days) {
		if (days < 1) {
			return DEFAULT_DAYS;
		}
		return Math.min(days, MAX_DAYS);
	}

	static Date daysAgo(int days) {
		return new Date(System.currentTimeMillis() - days * 24L * 3600L * 1000L);
	}

	static Date startOfToday() {
		return Date.from(LocalDate.now().atStartOfDay(ZoneId.systemDefault()).toInstant());
	}

	static boolean isOpen(Long start, Long end, long now) {
		return (start == null || now >= start) && (end == null || now <= end);
	}

	static Long[] examWindow(ObjectMapper objectMapper, String settingJson) {
		Long[] window = new Long[] { null, null };
		if (!StringUtils.hasText(settingJson)) {
			return window;
		}
		try {
			JsonNode root = objectMapper.readTree(settingJson);
			JsonNode examSetting = root == null ? null : root.get("examSetting");
			if (examSetting == null || examSetting.isNull()) {
				return window;
			}
			window[0] = epochMillis(examSetting.get("startTime"));
			window[1] = epochMillis(examSetting.get("endTime"));
		}
		catch (RuntimeException e) {
			log.warn("解析项目设置的考试时间窗失败，按不限时间处理", e);
		}
		return window;
	}

	static Long epochMillis(JsonNode node) {
		return node == null || node.isNull() || !node.isNumber() ? null : node.asLong();
	}

	static long asLong(Object value) {
		if (value == null) {
			return 0L;
		}
		if (value instanceof Number number) {
			return number.longValue();
		}
		if (value instanceof Boolean flag) {
			return flag ? 1L : 0L;
		}
		try {
			return Long.parseLong(String.valueOf(value).trim());
		}
		catch (NumberFormatException e) {
			return 0L;
		}
	}

	static Integer asInteger(Object value) {
		if (value == null) {
			return null;
		}
		if (value instanceof Number number) {
			return number.intValue();
		}
		try {
			return Integer.valueOf(String.valueOf(value).trim());
		}
		catch (NumberFormatException e) {
			return null;
		}
	}

	static Double asDouble(Object value) {
		if (value == null) {
			return null;
		}
		if (value instanceof Number number) {
			return number.doubleValue();
		}
		try {
			return Double.valueOf(String.valueOf(value).trim());
		}
		catch (NumberFormatException e) {
			return null;
		}
	}

	static String asString(Object value) {
		return value == null ? null : String.valueOf(value);
	}

	static String dayKey(Object value) {
		if (value == null) {
			return null;
		}
		String text = String.valueOf(value).trim();
		return text.length() < 10 ? null : text.substring(0, 10);
	}

	static Date toDate(Object value) {
		if (value == null) {
			return null;
		}
		if (value instanceof Date date) {
			return date;
		}
		if (value instanceof java.time.LocalDateTime dateTime) {
			return Date.from(dateTime.atZone(ZoneId.systemDefault()).toInstant());
		}
		if (value instanceof java.time.LocalDate date) {
			return Date.from(date.atStartOfDay(ZoneId.systemDefault()).toInstant());
		}
		if (value instanceof java.time.Instant instant) {
			return Date.from(instant);
		}
		if (value instanceof Number number) {
			return new Date(number.longValue());
		}
		return null;
	}

	static Long toMillis(Object value) {
		Date date = toDate(value);
		return date == null ? null : date.getTime();
	}

	static Double roundOrNull(Double value) {
		return value == null ? null : round1(value);
	}

	static double round1(double value) {
		return Math.round(value * 10D) / 10D;
	}

	static Double extractPassScoreFromSetting(ObjectMapper objectMapper, String settingJson) {
		if (!StringUtils.hasText(settingJson)) return null;
		try {
			JsonNode passNode = objectMapper.readTree(settingJson).path("examSetting").path("passScore");
			if (passNode.isNumber() && passNode.asDouble() > 0) return passNode.asDouble();
		}
		catch (Exception ignored) {
		}
		return null;
	}

	static Double extractTotalScoreFromSurvey(ObjectMapper objectMapper, String surveyJson) {
		if (!StringUtils.hasText(surveyJson)) return null;
		try {
			double sum = sumExamScores(objectMapper.readTree(surveyJson));
			return sum > 0 ? sum : null;
		}
		catch (Exception ignored) {
			return null;
		}
	}

	static double sumExamScores(JsonNode node) {
		if (node == null || node.isMissingNode() || node.isNull()) return 0D;
		double total = 0D;
		JsonNode scoreNode = node.path("attribute").path("examScore");
		if (scoreNode.isNumber() && scoreNode.asDouble() > 0) total += scoreNode.asDouble();
		JsonNode children = node.path("children");
		if (children.isArray()) {
			for (JsonNode child : children) total += sumExamScores(child);
		}
		return total;
	}

}
