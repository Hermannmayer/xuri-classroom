package cn.surveyking.server.core.importer;

import cn.surveyking.server.core.uitls.NanoIdUtils;
import cn.surveyking.server.domain.dto.SurveySchema;
import org.springframework.util.StringUtils;

import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * 基础单文件 Markdown 题目解析器（支持 --- 或 ### 切题、围栏代码块与 $LaTeX$ 公式保留）。
 */
public class MarkdownQuestionParser {

	private static final Pattern HR_SPLIT = Pattern.compile("^\\s*[-*_]{3,}\\s*$");

	private static final Pattern H3_HEADING = Pattern.compile("^\\s*#{2,3}\\s+(.+)$");

	private static final Pattern H1_TITLE = Pattern.compile("^\\s*#\\s+(.+)$");

	private static final Pattern MARKER = Pattern.compile("【\\s*([^】]{1,12}?)\\s*】");

	private static final Pattern SCORE = Pattern.compile("[（(]\\s*(\\d+(?:\\.\\d+)?)\\s*分\\s*[）)]");

	private static final Pattern OPTION_LINE = Pattern.compile("^\\s*(?:[-*+]\\s+)?([A-Ha-h])\\s*[.、．)）:：]\\s*(.*)$");

	private static final Pattern META_LINE = Pattern.compile("^\\s*(?:\\*{0,2})(答案解析|参考答案|正确答案|答案|解析|难度|分数|分值|题型)(?:\\*{0,2})\\s*[:：]\\s*(.*)$");

	private static final Pattern CORRECT_FLAG = Pattern.compile("[（(]\\s*正确答案\\s*[）)]");

	private static final Pattern QUESTION_NO = Pattern.compile("^\\s*\\d+\\s*[.、．)）]\\s*");

	private static final Pattern BLOCK_MATH = Pattern.compile("\\$\\$([\\s\\S]+?)\\$\\$");

	private static final Pattern INLINE_MATH = Pattern.compile("(?<!\\\\)\\$([^$\\n]+?)(?<!\\\\)\\$");

	private final String rawMarkdown;

	private final Set<String> ids = new HashSet<>();

	private final List<ImportPreview.Warning> warnings = new ArrayList<>();

	public MarkdownQuestionParser(String rawMarkdown) {
		this.rawMarkdown = rawMarkdown == null ? "" : rawMarkdown;
	}

	public ImportPreview parse() {
		String normalized = rawMarkdown.replace("\r\n", "\n").replace("\r", "\n");
		String[] rawLines = normalized.split("\n", -1);
		String title = null;
		int startIdx = 0;
		for (int i = 0; i < rawLines.length; i++) {
			String trimmed = rawLines[i].trim();
			if (trimmed.isEmpty()) {
				continue;
			}
			Matcher h1 = H1_TITLE.matcher(trimmed);
			if (h1.matches()) {
				title = h1.group(1).trim();
				startIdx = i + 1;
			}
			break;
		}

		List<List<String>> blocks = splitBlocks(rawLines, startIdx);
		List<SurveySchema> questions = new ArrayList<>();
		int serial = 0;
		for (List<String> block : blocks) {
			SurveySchema q = parseBlock(block, ++serial);
			if (q != null) {
				questions.add(q);
			}
		}

		SurveySchema tree = SurveySchema.builder().id(newId()).type(SurveySchema.QuestionType.Survey).title(title)
				.children(questions).build();

		Map<String, Integer> byType = new LinkedHashMap<>();
		double totalScore = 0;
		for (SurveySchema question : questions) {
			byType.merge(question.getType().name(), 1, Integer::sum);
			Double score = question.getAttribute() == null ? null : question.getAttribute().getExamScore();
			totalScore += score == null ? 0 : score;
		}

		return ImportPreview.builder().title(title).tree(tree).flat(questions)
				.stats(ImportPreview.Stats.builder().total(questions.size()).score(totalScore).groups(0)
						.byType(byType).build())
				.warnings(warnings).build();
	}

	private List<List<String>> splitBlocks(String[] lines, int startIdx) {
		List<List<String>> blocks = new ArrayList<>();
		List<String> current = new ArrayList<>();
		boolean inFence = false;
		for (int i = startIdx; i < lines.length; i++) {
			String line = lines[i];
			String trimmed = line.trim();
			if (trimmed.startsWith("```")) {
				inFence = !inFence;
				current.add(line);
				continue;
			}
			if (!inFence && HR_SPLIT.matcher(line).matches()) {
				flushBlock(blocks, current);
				continue;
			}
			if (!inFence && H3_HEADING.matcher(line).matches() && hasNonBlank(current)) {
				flushBlock(blocks, current);
				current.add(line);
				continue;
			}
			current.add(line);
		}
		flushBlock(blocks, current);
		return blocks;
	}

	private void flushBlock(List<List<String>> blocks, List<String> current) {
		if (hasNonBlank(current)) {
			blocks.add(new ArrayList<>(current));
		}
		current.clear();
	}

	private boolean hasNonBlank(List<String> lines) {
		for (String line : lines) {
			if (StringUtils.hasText(line)) {
				return true;
			}
		}
		return false;
	}

	private SurveySchema parseBlock(List<String> block, int serial) {
		List<String> stemLines = new ArrayList<>();
		List<OptionEntry> options = new ArrayList<>();
		String marker = null;
		Double score = null;
		String answer = null;
		String analysis = null;
		boolean inFence = false;
		boolean optionsStarted = false;

		for (String rawLine : block) {
			String trimmed = rawLine.trim();
			if (trimmed.startsWith("```")) {
				inFence = !inFence;
				stemLines.add(rawLine);
				continue;
			}
			if (!inFence) {
				Matcher meta = META_LINE.matcher(rawLine);
				if (meta.matches()) {
					String key = meta.group(1);
					String val = meta.group(2).trim();
					if ("答案".equals(key) || "正确答案".equals(key) || "参考答案".equals(key)) {
						answer = val;
					}
					else if ("解析".equals(key) || "答案解析".equals(key)) {
						analysis = val;
					}
					else if ("分数".equals(key) || "分值".equals(key)) {
						score = parseScore(val, score);
					}
					else if ("题型".equals(key)) {
						marker = val;
					}
					continue;
				}
				Matcher opt = OPTION_LINE.matcher(rawLine);
				if (opt.matches()) {
					optionsStarted = true;
					String letter = opt.group(1).toUpperCase(Locale.ROOT);
					String text = opt.group(2).trim();
					boolean correct = CORRECT_FLAG.matcher(text).find();
					if (correct) {
						text = CORRECT_FLAG.matcher(text).replaceAll("").trim();
					}
					options.add(new OptionEntry(letter, text, correct));
					continue;
				}
			}
			if (!optionsStarted) {
				String line = rawLine;
				if (!inFence && stemLines.isEmpty()) {
					Matcher h3 = H3_HEADING.matcher(line);
					if (h3.matches()) {
						line = h3.group(1).trim();
					}
					Matcher mm = MARKER.matcher(line);
					if (mm.find()) {
						if (marker == null) {
							marker = mm.group(1).trim();
						}
						line = mm.replaceAll("").trim();
					}
					Matcher sm = SCORE.matcher(line);
					if (sm.find()) {
						score = parseScore(sm.group(1), score);
						line = sm.replaceAll("").trim();
					}
					line = QUESTION_NO.matcher(line).replaceFirst("").trim();
				}
				stemLines.add(line);
			}
		}

		String stemMd = String.join("\n", stemLines).trim();
		if (!StringUtils.hasText(stemMd)) {
			return null;
		}

		SurveySchema.QuestionType type = resolveType(marker, options, answer);
		boolean rich = containsMarkdownRichSyntax(stemMd);
		String stemRendered = rich ? renderMarkdownToSafeHtml(stemMd) : stemMd;

		SurveySchema.Attribute attr = new SurveySchema.Attribute();
		attr.setExamScore(score != null ? score : 5.0);
		if (rich) {
			attr.setRichTitle(true);
		}
		if (StringUtils.hasText(analysis)) {
			attr.setExamAnalysis(containsMarkdownRichSyntax(analysis) ? renderMarkdownToSafeHtml(analysis) : analysis);
		}

		List<SurveySchema> children = new ArrayList<>();
		List<SurveySchema.DataSource> dataSources = new ArrayList<>();
		if (type == SurveySchema.QuestionType.Radio || type == SurveySchema.QuestionType.Checkbox
				|| type == SurveySchema.QuestionType.Judge) {
			if (type == SurveySchema.QuestionType.Judge && options.isEmpty()) {
				options.add(new OptionEntry("A", "正确", false));
				options.add(new OptionEntry("B", "错误", false));
			}
			Set<String> answerLetters = extractAnswerLetters(answer, type == SurveySchema.QuestionType.Judge);
			for (OptionEntry entry : options) {
				String optId = newId();
				boolean isCorrect = entry.inlineCorrect || answerLetters.contains(entry.letter);
				boolean optRich = containsMarkdownRichSyntax(entry.text);
				String optTitle = optRich ? renderMarkdownToSafeHtml(entry.text) : entry.text;
				SurveySchema.Attribute optAttr = new SurveySchema.Attribute();
				if (isCorrect) {
					optAttr.setExamCorrectAnswer("true");
				}
				if (optRich) {
					optAttr.setRichTitle(true);
				}
				children.add(SurveySchema.builder().id(optId).type(SurveySchema.QuestionType.Option).title(optTitle)
						.attribute(optAttr).build());
				dataSources.add(new SurveySchema.DataSource(optTitle, optId, null));
			}
		}
		else {
			String childId = newId();
			SurveySchema.Attribute childAttr = new SurveySchema.Attribute();
			if (StringUtils.hasText(answer)) {
				childAttr.setExamCorrectAnswer(answer.trim());
			}
			children.add(SurveySchema.builder().id(childId).type(SurveySchema.QuestionType.Option).title("")
					.attribute(childAttr).build());
		}

		return SurveySchema.builder().id(newId()).type(type).title(stemRendered).attribute(attr)
				.children(children).dataSource(dataSources.isEmpty() ? null : dataSources).build();
	}

	private SurveySchema.QuestionType resolveType(String marker, List<OptionEntry> options, String answer) {
		if (StringUtils.hasText(marker)) {
			String m = marker.trim();
			if (m.contains("多选")) return SurveySchema.QuestionType.Checkbox;
			if (m.contains("判断")) return SurveySchema.QuestionType.Judge;
			if (m.contains("填空")) return SurveySchema.QuestionType.FillBlank;
			if (m.contains("简答") || m.contains("编程") || m.contains("问答") || m.contains("论述")) {
				return SurveySchema.QuestionType.Textarea;
			}
			if (m.contains("单选")) return SurveySchema.QuestionType.Radio;
		}
		if (!options.isEmpty()) {
			long inlineCount = options.stream().filter(o -> o.inlineCorrect).count();
			Set<String> letters = extractAnswerLetters(answer, false);
			if (inlineCount > 1 || letters.size() > 1) {
				return SurveySchema.QuestionType.Checkbox;
			}
			return SurveySchema.QuestionType.Radio;
		}
		if (StringUtils.hasText(answer)) {
			String norm = answer.trim().toUpperCase(Locale.ROOT);
			if ("对".equals(norm) || "错".equals(norm) || "正确".equals(norm) || "错误".equals(norm)
					|| "T".equals(norm) || "F".equals(norm) || "TRUE".equals(norm) || "FALSE".equals(norm)
					|| "✓".equals(norm) || "✗".equals(norm)) {
				return SurveySchema.QuestionType.Judge;
			}
			return SurveySchema.QuestionType.FillBlank;
		}
		return SurveySchema.QuestionType.Textarea;
	}

	private Set<String> extractAnswerLetters(String answer, boolean judge) {
		if (!StringUtils.hasText(answer)) {
			return Collections.emptySet();
		}
		String trimmed = answer.trim().toUpperCase(Locale.ROOT);
		if (judge) {
			if (trimmed.contains("对") || trimmed.contains("正确") || "T".equals(trimmed) || "TRUE".equals(trimmed)
					|| "✓".equals(trimmed) || "√".equals(trimmed) || "A".equals(trimmed)) {
				return Collections.singleton("A");
			}
			if (trimmed.contains("错") || "F".equals(trimmed) || "FALSE".equals(trimmed)
					|| "✗".equals(trimmed) || "×".equals(trimmed) || "B".equals(trimmed)) {
				return Collections.singleton("B");
			}
		}
		Set<String> set = new HashSet<>();
		for (int i = 0; i < trimmed.length(); i++) {
			char c = trimmed.charAt(i);
			if (c >= 'A' && c <= 'H') {
				set.add(String.valueOf(c));
			}
		}
		return set;
	}

	private Double parseScore(String raw, Double fallback) {
		if (!StringUtils.hasText(raw)) {
			return fallback;
		}
		try {
			return Double.parseDouble(raw.replaceAll("[^0-9.]", ""));
		}
		catch (NumberFormatException ignored) {
			return fallback;
		}
	}

	private boolean containsMarkdownRichSyntax(String text) {
		return text.contains("```") || text.contains("`") || text.contains("$") || text.contains("**")
				|| text.contains("\n");
	}

	/** 轻量安全 Markdown 转 HTML：保留围栏代码块与 $LaTeX$ 公式节点，转义 HTML 实体防止 XSS */
	static String renderMarkdownToSafeHtml(String md) {
		if (!StringUtils.hasText(md)) {
			return "";
		}
		String[] lines = md.replace("\r\n", "\n").replace("\r", "\n").split("\n", -1);
		StringBuilder out = new StringBuilder();
		StringBuilder para = new StringBuilder();
		boolean inFence = false;
		StringBuilder codeBuf = new StringBuilder();

		for (String line : lines) {
			String trimmed = line.trim();
			if (trimmed.startsWith("```")) {
				if (!inFence) {
					flushParagraph(out, para);
					inFence = true;
					codeBuf.setLength(0);
				}
				else {
					out.append("<pre><code>").append(escapeHtml(codeBuf.toString())).append("</code></pre>");
					inFence = false;
				}
				continue;
			}
			if (inFence) {
				if (codeBuf.length() > 0) {
					codeBuf.append('\n');
				}
				codeBuf.append(line);
				continue;
			}
			if (trimmed.isEmpty()) {
				flushParagraph(out, para);
			}
			else {
				if (para.length() > 0) {
					para.append("<br />");
				}
				para.append(renderInline(line));
			}
		}
		if (inFence) {
			out.append("<pre><code>").append(escapeHtml(codeBuf.toString())).append("</code></pre>");
		}
		flushParagraph(out, para);
		return out.toString();
	}

	private static void flushParagraph(StringBuilder out, StringBuilder para) {
		if (para.length() > 0) {
			out.append("<p>").append(para).append("</p>");
			para.setLength(0);
		}
	}

	private static String renderInline(String line) {
		List<String> tokens = new ArrayList<>();
		// 1. 保护行内代码
		Matcher codeMatcher = Pattern.compile("`([^`\\n]+)`").matcher(line);
		StringBuffer sb = new StringBuffer();
		while (codeMatcher.find()) {
			int idx = tokens.size();
			tokens.add("<code>" + escapeHtml(codeMatcher.group(1)) + "</code>");
			codeMatcher.appendReplacement(sb, "\u0000TOK" + idx + "\u0000");
		}
		codeMatcher.appendTail(sb);
		String masked = sb.toString();

		// 2. 保护块级与行内公式 -> <span class="rt-formula" data-formula="...">
		masked = maskFormula(masked, BLOCK_MATH, tokens);
		masked = maskFormula(masked, INLINE_MATH, tokens);

		// 3. 转义其余文本并处理粗体/斜体
		String safe = escapeHtml(masked);
		safe = safe.replaceAll("\\*\\*([^*\\n]+)\\*\\*", "<strong>$1</strong>");
		safe = safe.replaceAll("(?<!\\*)\\*([^*\\n]+)\\*(?!\\*)", "<em>$1</em>");

		for (int i = 0; i < tokens.size(); i++) {
			safe = safe.replace("\u0000TOK" + i + "\u0000", tokens.get(i));
		}
		return safe;
	}

	private static String maskFormula(String input, Pattern pattern, List<String> tokens) {
		Matcher m = pattern.matcher(input);
		StringBuffer sb = new StringBuffer();
		while (m.find()) {
			String latex = m.group(1).trim();
			int idx = tokens.size();
			String escaped = escapeHtml(latex);
			tokens.add("<span class=\"rt-formula\" data-formula=\"" + escaped + "\">" + escaped + "</span>");
			m.appendReplacement(sb, "\u0000TOK" + idx + "\u0000");
		}
		m.appendTail(sb);
		return sb.toString();
	}

	private static String escapeHtml(String s) {
		return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace("\"", "&quot;");
	}

	private String newId() {
		String id;
		do {
			id = NanoIdUtils.randomNanoId(4);
		}
		while (!ids.add(id));
		return id;
	}

	private static final class OptionEntry {
		final String letter;
		final String text;
		final boolean inlineCorrect;

		OptionEntry(String letter, String text, boolean inlineCorrect) {
			this.letter = letter;
			this.text = text;
			this.inlineCorrect = inlineCorrect;
		}
	}

}
