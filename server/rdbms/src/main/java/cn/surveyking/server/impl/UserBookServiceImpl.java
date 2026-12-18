package cn.surveyking.server.impl;

import cn.surveyking.server.core.extension.event.AfterAnswerGradedEvent;
import cn.surveyking.server.core.uitls.AnswerScoreEvaluator;
import cn.surveyking.server.core.uitls.SchemaHelper;
import cn.surveyking.server.core.uitls.SecurityContextUtils;
import cn.surveyking.server.domain.dto.SurveySchema;
import cn.surveyking.server.domain.model.Answer;
import cn.surveyking.server.domain.model.AnswerGrade;
import cn.surveyking.server.domain.model.Project;
import cn.surveyking.server.domain.model.Template;
import cn.surveyking.server.domain.model.UserBook;
import cn.surveyking.server.mapper.AnswerGradeMapper;
import cn.surveyking.server.mapper.AnswerMapper;
import cn.surveyking.server.mapper.ProjectMapper;
import cn.surveyking.server.mapper.UserBookMapper;
import cn.surveyking.server.service.BaseService;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import com.baomidou.mybatisplus.spring.service.IService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.scheduling.annotation.Async;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;
import org.springframework.util.StringUtils;

import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.stream.Collectors;




@Service
@Transactional(rollbackFor = Exception.class)
@RequiredArgsConstructor
@Slf4j
public class UserBookServiceImpl extends BaseService<UserBookMapper, UserBook> implements IService<UserBook> {

	private final TemplateServiceImpl templateService;

	private final AnswerMapper answerMapper;

	private final ProjectMapper projectMapper;

	private final AnswerGradeMapper answerGradeMapper;




	public static final Integer BOOK_TYPE_WRONG = 1;




	public static final Integer BOOK_TYPE_FAVORITE = 2;

	private static final Object[] UPSERT_LOCKS = createUpsertLocks(64);

	private static Object[] createUpsertLocks(int count) {
		Object[] locks = new Object[count];
		for (int i = 0; i < count; i++) {
			locks[i] = new Object();
		}
		return locks;
	}

	private static Object lockFor(String userId, String projectId) {
		String key = (userId == null ? "" : userId) + "|" + (projectId == null ? "" : projectId);
		return UPSERT_LOCKS[Math.floorMod(key.hashCode(), UPSERT_LOCKS.length)];
	}

	/** 旧签名，保留只为兼容还没更新的调用点（SurveyServiceImpl#saveAnswer） */
	@Deprecated
	@Async
	public void saveWrongQuestion(LinkedHashMap<String, Double> questionScore) {
		try {
			if (!SecurityContextUtils.isAuthenticated()) {
				return;
			}
			doSaveWrongQuestion(questionScore, null, null, null, null, SecurityContextUtils.getUserId());
		}
		finally {
			SecurityContextHolder.clearContext();
		}
	}

	/** 保存错题（兼容旧调用方）：异步线程结束时清理 SecurityContext 避免线程池串号 */
	@Async
	public void saveWrongQuestion(LinkedHashMap<String, Double> questionScore, Map<String, Object> answer,
			SurveySchema survey, String projectId, String repoId) {
		try {
			if (!SecurityContextUtils.isAuthenticated()) {
				return;
			}
			doSaveWrongQuestion(questionScore, answer, survey, projectId, repoId, SecurityContextUtils.getUserId());
		}
		finally {
			SecurityContextHolder.clearContext();
		}
	}

	/** 保存错题：显式传入 userId，避免 @Async 线程池继承或泄漏 SecurityContext */
	@Async
	public void saveWrongQuestion(LinkedHashMap<String, Double> questionScore, Map<String, Object> answer,
			SurveySchema survey, String projectId, String repoId, String userId) {
		try {
			doSaveWrongQuestion(questionScore, answer, survey, projectId, repoId, userId);
		}
		finally {
			SecurityContextHolder.clearContext();
		}
	}

	/** 人工或 AI 批改完成后同步学员错题本：收录答错/未满分的主观题，移除已改判正确的题目 */
	@TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
	@Transactional(propagation = Propagation.REQUIRES_NEW, rollbackFor = Exception.class)
	public void onAnswerGraded(AfterAnswerGradedEvent event) {
		if (event == null || !StringUtils.hasText(event.answerId())) {
			return;
		}
		try {
			Answer answer = answerMapper.selectById(event.answerId());
			if (answer == null || !StringUtils.hasText(answer.getCreateBy())) {
				return;
			}
			SurveySchema survey = answer.getSurvey();
			if (survey == null && StringUtils.hasText(answer.getProjectId())) {
				Project project = projectMapper.selectById(answer.getProjectId());
				survey = project == null ? null : project.getSurvey();
			}
			if (survey == null) {
				return;
			}
			List<AnswerGrade> grades = answerGradeMapper.selectList(
					Wrappers.<AnswerGrade>lambdaQuery().eq(AnswerGrade::getAnswerId, answer.getId()));
			if (grades.isEmpty()) {
				return;
			}
			Map<String, SurveySchema> questionSchemas = questionSchemas(survey);
			@SuppressWarnings("unchecked")
			Map<String, Object> answerMap = answer.getAnswer();
			List<String> wrongQuestionIds = new ArrayList<>();
			List<String> correctQuestionIds = new ArrayList<>();
			for (AnswerGrade grade : grades) {
				if (grade == null || !StringUtils.hasText(grade.getQuestionId()) || grade.getScore() == null) {
					continue;
				}
				String questionId = grade.getQuestionId();
				SurveySchema qSchema = questionSchemas.get(questionId);
				Double maxScore = qSchema != null && qSchema.getAttribute() != null
						? qSchema.getAttribute().getExamScore() : null;
				boolean isCorrect = (maxScore != null && maxScore > 0) ? grade.getScore() >= maxScore
						: grade.getScore() > 0;
				if (isCorrect) {
					correctQuestionIds.add(questionId);
				}
				else if (answerMap == null || hasAnswer(answerMap, questionId)) {
					wrongQuestionIds.add(questionId);
				}
			}
			String userId = answer.getCreateBy();
			if (!wrongQuestionIds.isEmpty()) {
				upsertWrongQuestions(wrongQuestionIds, questionSchemas, survey, answer.getProjectId(),
						answer.getRepoId(), userId);
			}
			if (!correctQuestionIds.isEmpty()) {
				LambdaQueryWrapper<UserBook> removeQuery = Wrappers.<UserBook>lambdaQuery()
						.in(UserBook::getTemplateId, correctQuestionIds)
						.eq(UserBook::getType, BOOK_TYPE_WRONG)
						.eq(UserBook::getCreateBy, userId);
				if (StringUtils.hasText(answer.getProjectId())) {
					removeQuery.eq(UserBook::getProjectId, answer.getProjectId());
				}
				else {
					removeQuery.isNull(UserBook::getProjectId);
				}
				List<UserBook> existingBooks = list(removeQuery);
				List<String> idsToDelete = new ArrayList<>();
				List<UserBook> toPreserve = new ArrayList<>();
				for (UserBook ub : existingBooks) {
					if (StringUtils.hasText(ub.getNote())) {
						ub.setStatus(1);
						ub.setWrongTimes(0);
						toPreserve.add(ub);
					}
					else {
						idsToDelete.add(ub.getId());
					}
				}
				if (!toPreserve.isEmpty()) {
					updateBatchById(toPreserve);
				}
				if (!idsToDelete.isEmpty()) {
					removeByIds(idsToDelete);
				}
			}
		}
		catch (Exception e) {
			log.warn("批改后同步错题本失败: answerId={}, {}", event.answerId(), e.getMessage());
		}
	}

	/** 保存错题核心实现：仅收录已自动判分且判 0 分的客观题，跳过待人工批改的主观题 */
	private void doSaveWrongQuestion(LinkedHashMap<String, Double> questionScore, Map<String, Object> answer,
			SurveySchema survey, String projectId, String repoId, String userId) {
		if (questionScore == null || questionScore.isEmpty() || !StringUtils.hasText(userId)) {
			return;
		}
		Map<String, SurveySchema> questionSchemas = questionSchemas(survey);
		List<String> wrongQuestionIds = questionScore.entrySet().stream()
				.filter(entry -> entry.getValue() != null && entry.getValue() == 0).map(Map.Entry::getKey)
				.filter(questionId -> {
					SurveySchema qSchema = questionSchemas.get(questionId);
					return qSchema == null || !AnswerScoreEvaluator.isManual(qSchema);
				})
				.filter(questionId -> answer == null || hasAnswer(answer, questionId)).collect(Collectors.toList());
		if (wrongQuestionIds.isEmpty()) {
			return;
		}
		upsertWrongQuestions(wrongQuestionIds, questionSchemas, survey, projectId, repoId, userId);
	}

	private void upsertWrongQuestions(List<String> wrongQuestionIds, Map<String, SurveySchema> questionSchemas,
			SurveySchema survey, String projectId, String repoId, String userId) {
		List<String> distinctIds = wrongQuestionIds.stream().filter(StringUtils::hasText).distinct()
				.collect(Collectors.toList());
		if (distinctIds.isEmpty()) {
			return;
		}
		synchronized (lockFor(userId, projectId)) {
			LambdaQueryWrapper<UserBook> existQuery = Wrappers.<UserBook>lambdaQuery()
					.in(UserBook::getTemplateId, distinctIds).eq(UserBook::getType, BOOK_TYPE_WRONG)
					.eq(UserBook::getCreateBy, userId);
			if (StringUtils.hasText(projectId)) {
				existQuery.eq(UserBook::getProjectId, projectId);
			}
			else {
				existQuery.isNull(UserBook::getProjectId);
			}
			Map<String, UserBook> existByTemplateId = new LinkedHashMap<>();
			for (UserBook ub : list(existQuery)) {
				if (ub != null && StringUtils.hasText(ub.getTemplateId())) {
					existByTemplateId.putIfAbsent(ub.getTemplateId(), ub);
				}
			}
			List<UserBook> toUpdate = new ArrayList<>(existByTemplateId.values());
			toUpdate.forEach(userBook -> {
				userBook.setWrongTimes(Optional.ofNullable(userBook.getWrongTimes()).orElse(0) + 1);
				userBook.setStatus(0);
				if (userBook.getQuestionSnapshot() == null) {
					SurveySchema snap = questionSchemas.get(userBook.getTemplateId());
					if (snap != null) {
						userBook.setQuestionSnapshot(snap.deepCopy());
					}
				}
			});
			if (!toUpdate.isEmpty()) {
				updateBatchById(toUpdate);
			}

			Set<String> existIdSet = existByTemplateId.keySet();
			List<String> notExistQuestionIds = distinctIds.stream().filter(questionId -> !existIdSet.contains(questionId))
					.collect(Collectors.toList());
			if (notExistQuestionIds.isEmpty()) {
				return;
			}
			Map<String, Template> templates = templateService.listByIds(notExistQuestionIds).stream()
					.collect(Collectors.toMap(Template::getId, template -> template, (left, right) -> left));
			Map<String, String> titles = questionTitles(survey);
			List<UserBook> toSave = notExistQuestionIds.stream().map(questionId -> {
				UserBook userBook = new UserBook();
				userBook.setCreateBy(userId);
				userBook.setWrongTimes(1);
				userBook.setTemplateId(questionId);
				Template template = templates.get(questionId);
				userBook.setName(resolveName(template, titles.get(questionId), questionId));
				userBook.setType(BOOK_TYPE_WRONG);
				userBook.setProjectId(StringUtils.hasText(projectId) ? projectId : null);
				userBook.setRepoId(template != null ? template.getRepoId() : repoId);
				SurveySchema snap = questionSchemas.get(questionId);
				if (snap == null && template != null && template.getTemplate() != null) {
					snap = template.getTemplate().deepCopy();
					snap.setId(template.getId());
				}
				if (snap != null) {
					userBook.setQuestionSnapshot(snap.deepCopy());
				}
				return userBook;
			}).collect(Collectors.toList());
			try {
				saveBatch(toSave);
			}
			catch (DuplicateKeyException e) {
				log.debug("并发写入错题本命中唯一约束，跳过重复记录: userId={}, projectId={}", userId, projectId);
			}
		}
	}

	/** 答案里这道题是否真的作答：null / 空白字符串 / 空集合 / 空对象都算没答 */
	private boolean hasAnswer(Map<String, Object> answer, String questionId) {
		Object value = answer.get(questionId);
		if (value == null) {
			return false;
		}
		if (value instanceof String) {
			return StringUtils.hasText((String) value);
		}
		if (value instanceof Collection) {
			return !((Collection<?>) value).isEmpty();
		}
		if (value instanceof Map) {
			return !((Map<?, ?>) value).isEmpty();
		}
		return true;
	}

	/** 递归收集试卷中每道数据题的原始节点（保留富文本与解析，用于错题快照） */
	private Map<String, SurveySchema> questionSchemas(SurveySchema survey) {
		if (survey == null) {
			return Collections.emptyMap();
		}
		Map<String, SurveySchema> map = new LinkedHashMap<>();
		collectQuestionSchemas(survey, map);
		return map;
	}

	private void collectQuestionSchemas(SurveySchema node, Map<String, SurveySchema> out) {
		if (node == null) {
			return;
		}
		if (node.getType() != null && SurveySchema.QuestionType.dataType().contains(node.getType())
				&& StringUtils.hasText(node.getId())) {
			out.putIfAbsent(node.getId(), node);
		}
		if (node.getChildren() != null) {
			for (SurveySchema child : node.getChildren()) {
				collectQuestionSchemas(child, out);
			}
		}
	}

	/** 题目 id → 题干（含设计器自建题；题库题优先用模板名，这里只做兜底） */
	private Map<String, String> questionTitles(SurveySchema survey) {
		if (survey == null) {
			return Collections.emptyMap();
		}
		return SchemaHelper.flatSurveySchema(survey).stream()
				.filter(question -> StringUtils.hasText(question.getId()) && StringUtils.hasText(question.getTitle()))
				.collect(Collectors.toMap(SurveySchema::getId, SurveySchema::getTitle, (left, right) -> left));
	}

	/** 名称兜底顺序：模板名 → 题干（截断 200 字）→ 「题目 xxxxxxxx」 */
	private String resolveName(Template template, String title, String questionId) {
		if (template != null && StringUtils.hasText(template.getName())) {
			return template.getName();
		}
		if (StringUtils.hasText(title)) {
			return title.length() > 200 ? title.substring(0, 200) : title;
		}
		String shortId = questionId != null && questionId.length() > 8 ? questionId.substring(0, 8) : questionId;
		return "题目 " + shortId;
	}

}
