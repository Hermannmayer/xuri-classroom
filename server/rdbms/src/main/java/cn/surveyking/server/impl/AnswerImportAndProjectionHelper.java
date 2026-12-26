// 答卷回收站、投影重建与导入落库辅助协作者。
package cn.surveyking.server.impl;

import cn.surveyking.server.core.constant.ProjectModeEnum;
import cn.surveyking.server.core.uitls.AnswerScoreEvaluator;
import cn.surveyking.server.core.uitls.ContextHelper;
import cn.surveyking.server.domain.dto.AnswerExamInfo;
import cn.surveyking.server.domain.dto.AnswerQuery;
import cn.surveyking.server.domain.dto.AnswerView;
import cn.surveyking.server.domain.model.Answer;
import cn.surveyking.server.domain.model.AnswerItem;
import cn.surveyking.server.domain.model.Project;
import cn.surveyking.server.mapper.AnswerItemMapper;
import cn.surveyking.server.mapper.ProjectMapper;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.util.StringUtils;

import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.stream.Collectors;

final class AnswerImportAndProjectionHelper {

	private AnswerImportAndProjectionHelper() {
	}

	/** 批量从答卷明细投影重建答案视图。 */
	static void fillAnswersFromProjection(AnswerItemMapper answerItemMapper,
			AnswerItemAnswerRebuilder rebuilder, List<AnswerView> views) {
		if (views == null || views.isEmpty()) {
			return;
		}
		List<String> answerIds = views.stream()
			.map(AnswerView::getId)
			.filter(Objects::nonNull)
			.collect(Collectors.toList());
		Map<String, List<AnswerItem>> itemsByAnswer = new HashMap<>();
		for (int from = 0; from < answerIds.size(); from += 500) {
			List<String> chunk = answerIds.subList(from, Math.min(from + 500, answerIds.size()));
			for (AnswerItem item : answerItemMapper.selectByAnswerIds(chunk)) {
				itemsByAnswer.computeIfAbsent(item.getAnswerId(), key -> new ArrayList<>()).add(item);
			}
		}
		views.forEach(view -> view.setAnswer(
				rebuilder.rebuild(itemsByAnswer.getOrDefault(view.getId(), Collections.emptyList()))));
	}

	/** 导出复用列表筛选：透传当前 HTTP 请求的 tempSave / aiReview 条件。 */
	static void applyExportHttpFilters(AnswerQuery answerQuery) {
		if ("ai".equalsIgnoreCase(answerQuery.getGradeStatus())) {
			answerQuery.setAiReview(Boolean.TRUE);
			answerQuery.setGradeStatus(null);
		}
		HttpServletRequest httpRequest = null;
		try {
			httpRequest = ContextHelper.getCurrentHttpRequest();
		}
		catch (Exception ignored) {
		}
		if (httpRequest == null) {
			return;
		}
		String tempSaveParam = httpRequest.getParameter("tempSave");
		if (StringUtils.hasText(tempSaveParam)) {
			try {
				answerQuery.setTempSave(Integer.valueOf(tempSaveParam.trim()));
			}
			catch (NumberFormatException ignored) {
			}
		}
		String aiReviewParam = httpRequest.getParameter("aiReview");
		if ("true".equalsIgnoreCase(aiReviewParam == null ? null : aiReviewParam.trim())) {
			answerQuery.setAiReview(Boolean.TRUE);
		}
	}

	/** 事务提交后再执行（无事务时立即执行）。 */
	static void runAfterCommit(Runnable action) {
		if (TransactionSynchronizationManager.isSynchronizationActive()) {
			TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
				@Override
				public void afterCommit() {
					action.run();
				}
			});
		}
		else {
			action.run();
		}
	}

	/** 导入时的计分开关：显式配置优先，未配置时考试默认计分。 */
	static boolean importedScoringEnabled(Project project) {
		Boolean flag = project.getSetting() == null || project.getSetting().getExamSetting() == null ? null
				: project.getSetting().getExamSetting().getScoringEnabled();
		return flag != null ? flag : ProjectModeEnum.exam.equals(project.getMode());
	}

	/** 为 Excel 导入答卷补齐交卷标志与自动判分信息。 */
	static void prepareImportedAnswers(ProjectMapper projectMapper, List<Answer> answers,
			Map<String, Project> projectCache) {
		for (Answer answer : answers) {
			if (answer.getTempSave() == null) {
				answer.setTempSave(1);
			}
			Project project = answer.getProjectId() == null ? null
					: projectCache.computeIfAbsent(answer.getProjectId(), projectMapper::selectById);
			if (project == null || project.getSurvey() == null) {
				continue;
			}
			if (importedScoringEnabled(project) && answer.getAnswer() != null) {
				AnswerScoreEvaluator evaluator = new AnswerScoreEvaluator(project.getSurvey(), answer.getAnswer());
				answer.setExamScore(evaluator.eval());
				AnswerExamInfo examInfo = new AnswerExamInfo();
				examInfo.setQuestionScore(evaluator.getQuestionScore());
				answer.setExamInfo(examInfo);
			}
		}
	}

}
