// 题库 AI 体检的候选重复题预筛、提示词文本拼装与去重结果解析辅助。
package cn.surveyking.server.impl;

import cn.surveyking.server.domain.dto.AiRepoAuditView;
import cn.surveyking.server.domain.dto.SurveySchema;
import org.springframework.util.StringUtils;
import tools.jackson.databind.JsonNode;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

final class AiRepoAuditDupHelper {

	private AiRepoAuditDupHelper() {
	}

	static String buildQuestions(List<AiRepoAuditServiceImpl.Candidate> batch, int maxTitleChars) {
		StringBuilder text = new StringBuilder();
		int index = 0;
		for (AiRepoAuditServiceImpl.Candidate candidate : batch) {
			index++;
			SurveySchema schema = candidate.schema();
			text.append("[idx=").append(index).append("]\n");
			text.append("题型：").append(AiRepoAuditSchemaSupport.typeLabel(schema.getType())).append('\n');
			text.append("题干：").append(AiAssistSupport.plainTitle(candidate.title(), maxTitleChars)).append('\n');
			String options = AiRepoAuditSchemaSupport.optionsText(schema);
			if (StringUtils.hasText(options)) {
				text.append("选项：").append(options).append('\n');
			}
			String answer = AiRepoAuditSchemaSupport.answerText(schema);
			text.append("参考答案：").append(StringUtils.hasText(answer) ? answer : "（未提供）").append('\n');
			text.append("当前难度：")
					.append(StringUtils.hasText(candidate.difficulty()) ? candidate.difficulty() : "未标注")
					.append('\n');
			text.append("当前章节：").append(StringUtils.hasText(candidate.chapter()) ? candidate.chapter() : "未标注")
					.append('\n');
			text.append("当前标签：")
					.append(AiRepoAuditSchemaSupport.isEmptyTag(candidate.tag()) ? "无"
							: String.join("、", AiRepoAuditSchemaSupport.tagList(candidate.tag())))
					.append('\n');
			text.append("当前解析：").append(AiRepoAuditSchemaSupport.hasAnalysis(schema) ? "已有（不需要补）" : "无（请补）")
					.append('\n');
		}
		return text.toString();
	}

	static List<AiRepoAuditServiceImpl.DupGroup> preScreen(List<AiRepoAuditServiceImpl.Candidate> candidates,
			int minDupTitle, int maxDupGroups, double nearDupThreshold) {
		Map<String, List<AiRepoAuditServiceImpl.Candidate>> byText = new LinkedHashMap<>();
		List<String> keys = new ArrayList<>(candidates.size());
		for (AiRepoAuditServiceImpl.Candidate candidate : candidates) {
			String key = AiRepoAuditHelper.normalize(candidate.title());
			keys.add(key);
			if (key.length() < minDupTitle) {
				continue;
			}
			byText.computeIfAbsent(key, ignored -> new ArrayList<>()).add(candidate);
		}
		List<AiRepoAuditServiceImpl.DupGroup> groups = new ArrayList<>();
		Set<String> seenPairs = new HashSet<>();
		for (List<AiRepoAuditServiceImpl.Candidate> same : byText.values()) {
			if (same.size() < 2) {
				continue;
			}
			for (int left = 0; left < same.size(); left++) {
				for (int right = left + 1; right < same.size(); right++) {
					seenPairs.add(AiRepoAuditHelper.pairKey(same.get(left).id(), same.get(right).id()));
				}
			}
			groups.add(new AiRepoAuditServiceImpl.DupGroup(new ArrayList<>(same), 1D, true));
			if (groups.size() >= maxDupGroups) {
				return groups;
			}
		}
		for (int left = 0; left < candidates.size() && groups.size() < maxDupGroups; left++) {
			String a = keys.get(left);
			if (a.length() < minDupTitle) {
				continue;
			}
			for (int right = left + 1; right < candidates.size() && groups.size() < maxDupGroups; right++) {
				AiRepoAuditServiceImpl.Candidate leftItem = candidates.get(left);
				AiRepoAuditServiceImpl.Candidate rightItem = candidates.get(right);
				if (!seenPairs.add(AiRepoAuditHelper.pairKey(leftItem.id(), rightItem.id()))) {
					continue;
				}
				String b = keys.get(right);
				if (b.length() < minDupTitle) {
					continue;
				}
				double similarity = AiRepoAuditHelper.literalSimilarity(a, b);
				if (similarity < nearDupThreshold) {
					continue;
				}
				groups.add(new AiRepoAuditServiceImpl.DupGroup(List.of(leftItem, rightItem), similarity, false));
			}
		}
		return groups;
	}

	static String buildPairs(List<AiRepoAuditServiceImpl.DupGroup> batch, int maxTitleChars) {
		StringBuilder text = new StringBuilder();
		int index = 0;
		for (AiRepoAuditServiceImpl.DupGroup group : batch) {
			index++;
			text.append('[').append(index).append("] ids=");
			List<String> ids = new ArrayList<>(group.items().size());
			for (AiRepoAuditServiceImpl.Candidate candidate : group.items()) {
				ids.add(candidate.id());
			}
			text.append(String.join(",", ids)).append('\n');
			for (AiRepoAuditServiceImpl.Candidate candidate : group.items()) {
				text.append("- ").append(candidate.id()).append("：")
						.append(AiAssistSupport.plainTitle(candidate.title(), maxTitleChars)).append('\n');
			}
			text.append("字面相似度：").append(AiRepoAuditHelper.round2(group.similarity()))
					.append(group.literalEqual() ? "（题干文字完全相同）" : "（按文字比对，未看语义）").append('\n');
		}
		return text.toString();
	}

	static List<AiRepoAuditView.Duplicate> parseDuplicates(String json,
			Map<String, AiRepoAuditServiceImpl.Candidate> byId, AiAssistSupport support, int maxPatchTitleChars,
			double minSimilarity, int maxReasonChars) {
		JsonNode root = support.readJson(json, "AI 查重");
		JsonNode array = root == null ? null : (root.isArray() ? root : root.path("duplicates"));
		List<AiRepoAuditView.Duplicate> duplicates = new ArrayList<>();
		if (array == null || !array.isArray()) {
			return duplicates;
		}
		for (JsonNode node : array) {
			JsonNode idNode = node.path("ids");
			if (!idNode.isArray()) {
				continue;
			}
			List<String> ids = new ArrayList<>();
			List<String> titles = new ArrayList<>();
			Set<String> added = new HashSet<>();
			for (JsonNode item : idNode) {
				String id = item.asText("");
				AiRepoAuditServiceImpl.Candidate candidate = byId.get(id);
				if (candidate == null || !added.add(id)) {
					continue;
				}
				ids.add(id);
				titles.add(AiAssistSupport.plainTitle(candidate.title(), maxPatchTitleChars));
			}
			if (ids.size() < 2) {
				continue;
			}
			double similarity = AiRepoAuditHelper.clamp(node.path("similarity").asDouble(0D), 0D, 1D);
			String suggestion = AiRepoAuditHelper.normalizeSuggestion(AiRepoAuditHelper.text(node, "suggestion"));
			if (similarity < minSimilarity && !"merge".equals(suggestion)) {
				continue;
			}
			AiRepoAuditView.Duplicate duplicate = new AiRepoAuditView.Duplicate();
			duplicate.setIds(ids);
			duplicate.setTitles(titles);
			duplicate.setSimilarity(Double.valueOf(AiRepoAuditHelper.round2(similarity)));
			duplicate.setReason(AiRepoAuditHelper.truncate(AiRepoAuditHelper.text(node, "reason"), maxReasonChars));
			duplicate.setSuggestion(suggestion);
			duplicates.add(duplicate);
		}
		return duplicates;
	}

	static List<AiRepoAuditView.Duplicate> literalDuplicates(List<AiRepoAuditServiceImpl.DupGroup> groups,
			int maxPatchTitleChars) {
		List<AiRepoAuditView.Duplicate> duplicates = new ArrayList<>();
		for (AiRepoAuditServiceImpl.DupGroup group : groups) {
			if (!group.literalEqual()) {
				continue;
			}
			List<String> ids = new ArrayList<>();
			List<String> titles = new ArrayList<>();
			for (AiRepoAuditServiceImpl.Candidate candidate : group.items()) {
				ids.add(candidate.id());
				titles.add(AiAssistSupport.plainTitle(candidate.title(), maxPatchTitleChars));
			}
			AiRepoAuditView.Duplicate duplicate = new AiRepoAuditView.Duplicate();
			duplicate.setIds(ids);
			duplicate.setTitles(titles);
			duplicate.setSimilarity(Double.valueOf(1D));
			duplicate.setReason("题干文字完全相同（AI 查重不可用，已退化为字面比对，请人工确认选项是否一致）");
			duplicate.setSuggestion("review");
			duplicates.add(duplicate);
		}
		return duplicates;
	}

}
