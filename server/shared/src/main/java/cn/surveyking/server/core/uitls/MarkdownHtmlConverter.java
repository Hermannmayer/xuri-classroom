package cn.surveyking.server.core.uitls;

import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * 轻量级 Markdown → HTML 转换器（用于 GitHub Release 更新说明等外部 Markdown 内容）。
 * 输出标签全部落在 {@link RichTextSanitizer} 白名单内，调用方仍应配合 RichTextSanitizer.clean() 落库。
 */
public final class MarkdownHtmlConverter {

	private static final Pattern BLOCK_HTML_START = Pattern
			.compile("^<(?:p|div|h[1-6]|ul|ol|blockquote|pre|table)\\b[\\s\\S]*>", Pattern.CASE_INSENSITIVE);

	private static final Pattern HEADING_LINE = Pattern.compile("^(#{1,6})\\s+(.+?)\\s*#*$");

	private static final Pattern HR_LINE = Pattern.compile("^\\s*([-*_])(?:\\s*\\1){2,}\\s*$");

	private static final Pattern QUOTE_LINE = Pattern.compile("^\\s*>\\s?(.*)$");

	private static final Pattern UL_LINE = Pattern.compile("^\\s*[-*+]\\s+(.+)$");

	private static final Pattern OL_LINE = Pattern.compile("^\\s*\\d+\\.\\s+(.+)$");

	private static final Pattern TABLE_SEP_LINE = Pattern
			.compile("^\\s*\\|?\\s*:?-{3,}:?\\s*(?:\\|\\s*:?-{3,}:?\\s*)+\\|?\\s*$");

	private static final Pattern INLINE_CODE = Pattern.compile("`([^`\\n]+)`");

	private static final Pattern INLINE_LINK = Pattern.compile("\\[([^\\]]+)\\]\\((https?://[^)\\s]+)\\)");

	private static final Pattern INLINE_BOLD_STAR = Pattern.compile("\\*\\*([^*\\n]+)\\*\\*");

	private static final Pattern INLINE_BOLD_UNDER = Pattern.compile("__([^_\\n]+)__");

	private static final Pattern INLINE_STRIKE = Pattern.compile("~~([^~\\n]+)~~");

	private static final Pattern INLINE_ITALIC = Pattern.compile("(?<!\\*)\\*([^*\\n]+)\\*(?!\\*)");

	private MarkdownHtmlConverter() {
	}

	/** 把 Markdown 转为语义化 HTML；若本身已是块级 HTML 则原样返回 */
	public static String toHtml(String raw) {
		if (raw == null || raw.isBlank()) {
			return "";
		}
		String normalized = raw.replace("\r\n", "\n").replace("\r", "\n").trim();
		if (BLOCK_HTML_START.matcher(normalized).find()) {
			return normalized;
		}
		String[] lines = normalized.split("\n", -1);
		StringBuilder out = new StringBuilder();
		int i = 0;
		while (i < lines.length) {
			String line = lines[i];
			String trimmed = line.trim();
			if (trimmed.isEmpty()) {
				i++;
				continue;
			}
			// 围栏代码块 ```
			if (trimmed.startsWith("```")) {
				StringBuilder code = new StringBuilder();
				i++;
				while (i < lines.length && !lines[i].trim().startsWith("```")) {
					if (code.length() > 0) {
						code.append('\n');
					}
					code.append(lines[i]);
					i++;
				}
				if (i < lines.length) {
					i++;
				}
				out.append("<pre><code>").append(escapeHtml(code.toString())).append("</code></pre>");
				continue;
			}
			// 分隔线
			if (HR_LINE.matcher(line).matches()) {
				out.append("<hr />");
				i++;
				continue;
			}
			// 标题（RichTextSanitizer 允许 h1-h4，5/6 级收敛为 h4）
			Matcher hm = HEADING_LINE.matcher(trimmed);
			if (hm.matches()) {
				int level = Math.min(4, hm.group(1).length());
				out.append("<h").append(level).append(">").append(renderInline(hm.group(2))).append("</h").append(level)
						.append(">");
				i++;
				continue;
			}
			// 引用块
			if (QUOTE_LINE.matcher(line).matches()) {
				List<String> quoteLines = new ArrayList<>();
				while (i < lines.length) {
					Matcher qm = QUOTE_LINE.matcher(lines[i]);
					if (!qm.matches()) {
						break;
					}
					quoteLines.add(renderInline(qm.group(1)));
					i++;
				}
				out.append("<blockquote><p>").append(String.join("<br />", quoteLines)).append("</p></blockquote>");
				continue;
			}
			// 管道表格
			if (line.contains("|") && i + 1 < lines.length && TABLE_SEP_LINE.matcher(lines[i + 1]).matches()) {
				List<String> headers = splitTableCells(line);
				i += 2;
				out.append("<table><thead><tr>");
				for (String h : headers) {
					out.append("<th>").append(renderInline(h)).append("</th>");
				}
				out.append("</tr></thead><tbody>");
				while (i < lines.length && lines[i].contains("|") && !lines[i].trim().isEmpty()) {
					List<String> cells = splitTableCells(lines[i]);
					out.append("<tr>");
					for (String c : cells) {
						out.append("<td>").append(renderInline(c)).append("</td>");
					}
					out.append("</tr>");
					i++;
				}
				out.append("</tbody></table>");
				continue;
			}
			// 无序列表
			if (UL_LINE.matcher(line).matches()) {
				out.append("<ul>");
				while (i < lines.length) {
					Matcher um = UL_LINE.matcher(lines[i]);
					if (!um.matches()) {
						break;
					}
					out.append("<li>").append(renderInline(um.group(1))).append("</li>");
					i++;
				}
				out.append("</ul>");
				continue;
			}
			// 有序列表
			if (OL_LINE.matcher(line).matches()) {
				out.append("<ol>");
				while (i < lines.length) {
					Matcher om = OL_LINE.matcher(lines[i]);
					if (!om.matches()) {
						break;
					}
					out.append("<li>").append(renderInline(om.group(1))).append("</li>");
					i++;
				}
				out.append("</ol>");
				continue;
			}
			// 普通段落（遇到空行或下一个块级语法结束）
			List<String> para = new ArrayList<>();
			while (i < lines.length) {
				String cur = lines[i];
				String curTrim = cur.trim();
				if (curTrim.isEmpty() || curTrim.startsWith("```") || HR_LINE.matcher(cur).matches()
						|| HEADING_LINE.matcher(curTrim).matches() || QUOTE_LINE.matcher(cur).matches()
						|| UL_LINE.matcher(cur).matches() || OL_LINE.matcher(cur).matches()) {
					break;
				}
				para.add(renderInline(curTrim));
				i++;
			}
			if (!para.isEmpty()) {
				out.append("<p>").append(String.join("<br />", para)).append("</p>");
			}
		}
		return out.toString();
	}

	/** 剥离 HTML 标签与常见 Markdown 标记，供公告列表摘要等纯文本场景使用 */
	public static String toPlainText(String raw) {
		if (raw == null || raw.isBlank()) {
			return "";
		}
		String text = raw.replaceAll("(?i)<(?:/p|/div|/h[1-6]|/li|br\\s*/?)>", "\n")
				.replaceAll("<[^>]*>", " ")
				.replace("&nbsp;", " ")
				.replace("&amp;", "&")
				.replace("&lt;", "<")
				.replace("&gt;", ">")
				.replace("&quot;", "\"")
				.replace("&#39;", "'");
		text = text.replaceAll("```[a-zA-Z0-9_-]*", " ")
				.replaceAll("(^|\\s)#{1,6}\\s+", "$1")
				.replaceAll("(?m)^\\s*>\\s?", "")
				.replaceAll("(?m)^\\s*(?:[-*+]|\\d+\\.)\\s+", "")
				.replaceAll("\\[([^\\]]+)\\]\\((https?://[^)\\s]+)\\)", "$1")
				.replaceAll("\\*\\*([^*\\n]+)\\*\\*", "$1")
				.replaceAll("__([^_\\n]+)__", "$1")
				.replaceAll("~~([^~\\n]+)~~", "$1")
				.replaceAll("`([^`\\n]+)`", "$1");
		return text.replaceAll("\\s+", " ").trim();
	}

	private static String renderInline(String text) {
		if (text == null || text.isEmpty()) {
			return "";
		}
		// 先摘出反引号行内代码，避免内部 * _ [ 等符号被误解析
		List<String> codeTokens = new ArrayList<>();
		Matcher cm = INLINE_CODE.matcher(text);
		StringBuilder masked = new StringBuilder();
		while (cm.find()) {
			int idx = codeTokens.size();
			codeTokens.add("<code>" + escapeHtml(cm.group(1)) + "</code>");
			cm.appendReplacement(masked, Matcher.quoteReplacement("\u0000CODE" + idx + "\u0000"));
		}
		cm.appendTail(masked);

		String s = escapeHtml(masked.toString());
		s = INLINE_LINK.matcher(s).replaceAll("<a href=\"$2\">$1</a>");
		s = INLINE_BOLD_STAR.matcher(s).replaceAll("<strong>$1</strong>");
		s = INLINE_BOLD_UNDER.matcher(s).replaceAll("<strong>$1</strong>");
		s = INLINE_STRIKE.matcher(s).replaceAll("<s>$1</s>");
		s = INLINE_ITALIC.matcher(s).replaceAll("<em>$1</em>");

		for (int i = 0; i < codeTokens.size(); i++) {
			s = s.replace("\u0000CODE" + i + "\u0000", codeTokens.get(i));
		}
		return s;
	}

	private static List<String> splitTableCells(String line) {
		String s = line.trim();
		if (s.startsWith("|")) {
			s = s.substring(1);
		}
		if (s.endsWith("|")) {
			s = s.substring(0, s.length() - 1);
		}
		String[] parts = s.split("\\|", -1);
		List<String> cells = new ArrayList<>(parts.length);
		for (String part : parts) {
			cells.add(part.trim());
		}
		return cells;
	}

	private static String escapeHtml(String value) {
		if (value == null) {
			return "";
		}
		return value.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace("\"", "&quot;");
	}

}
