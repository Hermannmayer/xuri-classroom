// 用户错题本、收藏夹、笔记更新与原题可用性解析辅助。
package cn.surveyking.server.impl;

import cn.surveyking.server.core.common.PaginationResponse;
import cn.surveyking.server.core.uitls.AnswerScoreEvaluator;
import cn.surveyking.server.core.uitls.SchemaHelper;
import cn.surveyking.server.core.uitls.SecurityContextUtils;
import cn.surveyking.server.domain.dto.AnswerExamInfo;
import cn.surveyking.server.domain.dto.ExerciseProjectTemplate;
import cn.surveyking.server.domain.dto.ProjectView;
import cn.surveyking.server.domain.dto.SurveySchema;
import cn.surveyking.server.domain.dto.UserBookQuery;
import cn.surveyking.server.domain.dto.UserBookRequest;
import cn.surveyking.server.domain.dto.UserBookView;
import cn.surveyking.server.domain.dto.UserInfo;
import cn.surveyking.server.domain.mapper.UserBookViewMapper;
import cn.surveyking.server.domain.model.Answer;
import cn.surveyking.server.domain.model.Project;
import cn.surveyking.server.domain.model.Template;
import cn.surveyking.server.domain.model.UserBook;
import cn.surveyking.server.mapper.ProjectMapper;
import cn.surveyking.server.service.ProjectService;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.toolkit.CollectionUtils;
import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import jakarta.validation.ValidationException;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.util.StringUtils;

import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.function.Consumer;
import java.util.stream.Collectors;

import static cn.surveyking.server.impl.UserBookServiceImpl.BOOK_TYPE_WRONG;
import static com.baomidou.mybatisplus.core.toolkit.StringUtils.isNotBlank;

final class RepoUserBookHelper {

	private RepoUserBookHelper() {
	}

	static PaginationResponse<UserBookView> listUserBook(UserBookQuery query, UserBookServiceImpl userBookService,
			UserBookViewMapper userBookViewMapper, TemplateServiceImpl templateService, ProjectMapper projectMapper) {
		Page<UserBook> page = userBookService.pageByQuery(query,
				Wrappers.<UserBook>lambdaQuery().like(query.getName() != null, UserBook::getName, query.getName())
						.eq(query.getType() != null, UserBook::getType, query.getType())
						.ge(query.getStartDate() != null, UserBook::getCreateAt, query.getStartDate())
						.le(query.getEndDate() != null, UserBook::getCreateAt, query.getEndDate())
						.ge(query.getWrongTimesMin() != null, UserBook::getWrongTimes, query.getWrongTimesMin())
						.eq(query.getStatus() != null, UserBook::getStatus, query.getStatus())
						.eq(isNotBlank(query.getProjectId()), UserBook::getProjectId, query.getProjectId())
						.eq(isNotBlank(query.getRepoId()), UserBook::getRepoId, query.getRepoId())
						.eq(UserBook::getCreateBy, SecurityContextUtils.getUserId()));
		List<UserBook> records = page.getRecords();
		List<UserBookView> views = userBookViewMapper.toView(records);
		fillAvailability(views, records, templateService, projectMapper);
		return new PaginationResponse<>(page.getTotal(), views);
	}

	static SurveySchema findQuestionInSurvey(SurveySchema root, String questionId) {
		if (root == null || !StringUtils.hasText(questionId)) {
			return null;
		}
		if (questionId.equals(root.getId()) && root.getType() != null
				&& SurveySchema.QuestionType.dataType().contains(root.getType())) {
			return root;
		}
		if (root.getChildren() != null) {
			for (SurveySchema child : root.getChildren()) {
				SurveySchema found = findQuestionInSurvey(child, questionId);
				if (found != null) {
					return found;
				}
			}
		}
		return null;
	}

	static SurveySchema findProjectSurveyQuietly(String projectId, ProjectMapper projectMapper) {
		if (!StringUtils.hasText(projectId)) {
			return null;
		}
		if (ExerciseProjectTemplate.EXERCISE_PROJECT_ID.equals(projectId)) {
			ProjectView exercise = ExerciseProjectTemplate.getExerciseTemplate();
			return exercise != null ? exercise.getSurvey() : null;
		}
		Project project = projectMapper.selectById(projectId);
		return project != null ? project.getSurvey() : null;
	}

	static SurveySchema resolveBookQuestionSchema(UserBook userBook, TemplateServiceImpl templateService,
			ProjectMapper projectMapper) {
		if (StringUtils.hasText(userBook.getTemplateId())) {
			Template template = templateService.findReadableTemplate(userBook.getTemplateId());
			if (template != null && template.getTemplate() != null) {
				SurveySchema schema = template.getTemplate().deepCopy();
				schema.setId(template.getId());
				return schema;
			}
		}
		if (userBook.getQuestionSnapshot() != null) {
			SurveySchema snap = userBook.getQuestionSnapshot().deepCopy();
			if (!StringUtils.hasText(snap.getId()) && StringUtils.hasText(userBook.getTemplateId())) {
				snap.setId(userBook.getTemplateId());
			}
			return snap;
		}
		if (StringUtils.hasText(userBook.getProjectId()) && StringUtils.hasText(userBook.getTemplateId())) {
			SurveySchema projectSurvey = findProjectSurveyQuietly(userBook.getProjectId(), projectMapper);
			if (projectSurvey != null) {
				SurveySchema fromProject = findQuestionInSurvey(projectSurvey, userBook.getTemplateId());
				if (fromProject != null) {
					return fromProject.deepCopy();
				}
			}
		}
		return null;
	}

	static void fillAvailability(List<UserBookView> views, List<UserBook> records,
			TemplateServiceImpl templateService, ProjectMapper projectMapper) {
		if (CollectionUtils.isEmpty(views)) {
			return;
		}
		Map<String, UserBook> recordById = new HashMap<>();
		if (records != null) {
			for (UserBook record : records) {
				if (record.getId() != null) {
					recordById.put(record.getId(), record);
				}
			}
		}
		Map<String, String> reasonCache = new HashMap<>();
		Map<String, SurveySchema> projectSurveyCache = new HashMap<>();
		for (UserBookView view : views) {
			String templateId = view.getTemplateId();
			String cacheKey = templateId == null ? "" : templateId;
			String reason = reasonCache.computeIfAbsent(cacheKey,
					key -> templateService.unreadableReason(key.isEmpty() ? null : key));
			if (reason == null) {
				view.setAvailable(true);
				view.setUnavailableReason(null);
				continue;
			}
			UserBook record = recordById.get(view.getId());
			if (record != null && record.getQuestionSnapshot() != null) {
				view.setAvailable(true);
				view.setUnavailableReason(null);
				continue;
			}
			if (StringUtils.hasText(view.getProjectId()) && StringUtils.hasText(templateId)) {
				SurveySchema survey = projectSurveyCache.computeIfAbsent(view.getProjectId(),
						pid -> findProjectSurveyQuietly(pid, projectMapper));
				if (findQuestionInSurvey(survey, templateId) != null) {
					view.setAvailable(true);
					view.setUnavailableReason(null);
					continue;
				}
			}
			view.setAvailable(false);
			view.setUnavailableReason(reason);
		}
	}

	static SurveySchema getUserBookQuestion(String id, Boolean withAnswer, UserBookServiceImpl userBookService,
			TemplateServiceImpl templateService, ProjectMapper projectMapper) {
		UserBook userBook = userBookService.getOne(Wrappers.<UserBook>lambdaQuery().eq(UserBook::getId, id)
				.eq(UserBook::getCreateBy, SecurityContextUtils.getUserId()));
		if (userBook == null) {
			throw new AccessDeniedException("笔记不存在或无权查看");
		}
		SurveySchema schema = resolveBookQuestionSchema(userBook, templateService, projectMapper);
		if (schema == null) {
			throw new ValidationException("这道题现在打不开：原题已从题库与来源试卷中移除，可在错题本列表中清理该条记录。");
		}
		if (!Boolean.TRUE.equals(withAnswer)) {
			SchemaHelper.ignoreAttributes(schema, "examCorrectAnswer", "examScore", "examMatchRule", "examAnalysis");
		}
		return schema;
	}

	static void createUserBook(UserBookRequest request, UserBookServiceImpl userBookService,
			UserBookViewMapper userBookViewMapper, ProjectService projectService,
			TemplateServiceImpl templateService, AnswerServiceImpl answerService) {
		UserBook userBook = userBookViewMapper.fromRequest(request);
		if (UserBookServiceImpl.BOOK_TYPE_FAVORITE.equals(request.getType())) {
			assertFavoriteAllowed(request.getProjectId(), projectService);
			fillFavoriteMeta(userBook, request, templateService, answerService, projectService);
		}
		userBookService.save(userBook);
	}

	static List<String> listFavoriteTemplateIds(UserBookServiceImpl userBookService) {
		return userBookService
				.list(Wrappers.<UserBook>lambdaQuery().eq(UserBook::getCreateBy, SecurityContextUtils.getUserId())
						.eq(UserBook::getType, UserBookServiceImpl.BOOK_TYPE_FAVORITE).select(UserBook::getTemplateId))
				.stream().map(UserBook::getTemplateId).filter(StringUtils::hasText).distinct()
				.collect(Collectors.toList());
	}

	static boolean toggleFavorite(UserBookRequest request, UserBookServiceImpl userBookService,
			ProjectService projectService, TemplateServiceImpl templateService, AnswerServiceImpl answerService) {
		if (!StringUtils.hasText(request.getTemplateId())) {
			throw new ValidationException("缺少题目 id");
		}
		assertFavoriteAllowed(request.getProjectId(), projectService);
		String userId = SecurityContextUtils.getUserId();
		LambdaQueryWrapper<UserBook> query = Wrappers.<UserBook>lambdaQuery()
				.eq(UserBook::getTemplateId, request.getTemplateId())
				.eq(UserBook::getType, UserBookServiceImpl.BOOK_TYPE_FAVORITE).eq(UserBook::getCreateBy, userId);
		if (StringUtils.hasText(request.getProjectId())) {
			query.eq(UserBook::getProjectId, request.getProjectId());
		}
		else {
			query.isNull(UserBook::getProjectId);
		}
		UserBook existing = userBookService.getOne(query.last("LIMIT 1"));
		if (existing != null) {
			userBookService.removeById(existing.getId());
			return false;
		}
		UserBook favorite = new UserBook();
		favorite.setTemplateId(request.getTemplateId());
		favorite.setType(UserBookServiceImpl.BOOK_TYPE_FAVORITE);
		favorite.setProjectId(StringUtils.hasText(request.getProjectId()) ? request.getProjectId() : null);
		fillFavoriteMeta(favorite, request, templateService, answerService, projectService);
		userBookService.save(favorite);
		return true;
	}

	static void assertFavoriteAllowed(String projectId, ProjectService projectService) {
		if (!StringUtils.hasText(projectId)) {
			return;
		}
		ProjectView project = projectService.getProject(projectId);
		if (project != null && project.getSetting() != null && project.getSetting().getExamSetting() != null
				&& Boolean.FALSE.equals(project.getSetting().getExamSetting().getFavoriteEnabled())) {
			throw new ValidationException("本场考试已禁止收藏题目");
		}
	}

	static void fillFavoriteMeta(UserBook userBook, UserBookRequest request, TemplateServiceImpl templateService,
			AnswerServiceImpl answerService, ProjectService projectService) {
		String name = request.getName();
		String repoId = request.getRepoId();
		if (StringUtils.hasText(request.getTemplateId())) {
			Template template = templateService.findReadableTemplate(request.getTemplateId());
			if (template != null) {
				name = StringUtils.hasText(template.getName()) ? template.getName() : name;
				repoId = template.getRepoId();
				if (template.getTemplate() != null) {
					SurveySchema snap = template.getTemplate().deepCopy();
					snap.setId(template.getId());
					userBook.setQuestionSnapshot(snap);
				}
			}
			else if (StringUtils.hasText(request.getProjectId())) {
				String pid = request.getProjectId();
				String uid = SecurityContextUtils.getUserId();
				boolean allowedProject = SecurityContextUtils.isAdmin()
						|| SecurityContextUtils.hasAuthority("project:update")
						|| (StringUtils.hasText(uid) && answerService.count(Wrappers.<Answer>lambdaQuery()
								.eq(Answer::getProjectId, pid).eq(Answer::getCreateBy, uid)) > 0);
				if (!allowedProject) {
					throw new AccessDeniedException("无权收藏该项目的题目");
				}
				ProjectView proj = projectService.getProject(pid);
				if (proj != null && proj.getSurvey() != null) {
					SurveySchema fromProject = findQuestionInSurvey(proj.getSurvey(), request.getTemplateId());
					if (fromProject != null) {
						SurveySchema snap = fromProject.deepCopy();
						if (!SecurityContextUtils.isAdmin() && !SecurityContextUtils.hasAuthority("project:update")) {
							SchemaHelper.ignoreAttributes(snap, "examCorrectAnswer", "examAnalysis");
						}
						userBook.setQuestionSnapshot(snap);
					}
				}
			}
		}
		userBook.setName(StringUtils.hasText(name) ? name : "题目 " + request.getTemplateId());
		userBook.setRepoId(repoId);
	}

	@SuppressWarnings({ "rawtypes", "unchecked" })
	static UserBookView updateUserBook(UserBookRequest request, UserBookServiceImpl userBookService,
			UserBookViewMapper userBookViewMapper, TemplateServiceImpl templateService,
			AnswerServiceImpl answerService, Consumer<String> assertOwned,
			java.util.function.BiFunction<List<UserBook>, UserBookRequest, UserBook> selectForUpdate,
			Consumer<UserBook> clearNote) {
		UserBookView result = new UserBookView();
		UserBook userBook = userBookViewMapper.fromRequest(request);
		boolean noteProvided = request.getNote() != null;
		String normalizedNote = noteProvided ? request.getNote().trim() : null;
		userBook.setNote(normalizedNote);
		UserBook existingUserBook = null;
		if (userBook.getId() != null) {
			assertOwned.accept(userBook.getId());
			existingUserBook = userBookService.getById(userBook.getId());
		}
		else if (StringUtils.hasText(request.getTemplateId())) {
			List<UserBook> userBooks = userBookService
					.list(Wrappers.<UserBook>lambdaQuery().eq(UserBook::getTemplateId, request.getTemplateId())
							.eq(UserBook::getCreateBy, SecurityContextUtils.getUserId())
							.orderByDesc(UserBook::getUpdateAt).orderByDesc(UserBook::getCreateAt));
			existingUserBook = selectForUpdate.apply(userBooks, request);
			if (existingUserBook != null) {
				userBook.setId(existingUserBook.getId());
			}
		}
		if (noteProvided && !StringUtils.hasText(normalizedNote) && request.getAnswer() == null
				&& request.getPracticeCorrect() == null) {
			clearNote.accept(existingUserBook);
			return result;
		}
		if (request.getPracticeCorrect() != null && existingUserBook != null) {
			if (Boolean.TRUE.equals(request.getPracticeCorrect())) {
				int nextCorrect = Optional.ofNullable(existingUserBook.getCorrectTimes()).orElse(0) + 1;
				userBook.setCorrectTimes(nextCorrect);
				result.setCorrectTimes(nextCorrect);
				if (nextCorrect >= 2 && request.getStatus() == null) {
					userBook.setStatus(1);
					result.setStatus(1);
				}
			}
			else {
				int nextWrong = Optional.ofNullable(existingUserBook.getWrongTimes()).orElse(0) + 1;
				userBook.setWrongTimes(nextWrong);
				userBook.setCorrectTimes(0);
				result.setWrongTimes(nextWrong);
				result.setCorrectTimes(0);
				if (Objects.equals(existingUserBook.getStatus(), 1) && request.getStatus() == null) {
					userBook.setStatus(0);
					result.setStatus(0);
				}
			}
		}
		else if (request.getAnswer() != null) {
			Template template = templateService.getReadableTemplate(request.getTemplateId());
			userBook.setRepoId(template.getRepoId());
			userBook.setName(template.getName());
			userBook.setType(BOOK_TYPE_WRONG);
			SurveySchema schema = template.getTemplate();
			if (schema == null) {
				throw new ValidationException("题目内容缺失");
			}
			SurveySchema.Attribute attribute = schema.getAttribute();
			if (attribute == null) {
				attribute = SurveySchema.Attribute.builder().build();
				schema.setAttribute(attribute);
			}
			attribute.setExamScore(5.0);
			schema.setId(template.getId());
			Double qScore = new AnswerScoreEvaluator(schema, request.getAnswer()).eval();
			UserInfo userInfo = SecurityContextUtils.getUser();
			int baseCorrect = existingUserBook == null ? 0
					: Optional.ofNullable(existingUserBook.getCorrectTimes()).orElse(0);
			int baseWrong = existingUserBook == null ? 0
					: Optional.ofNullable(existingUserBook.getWrongTimes()).orElse(0);
			int threshold = userInfo == null ? 0 : Optional.ofNullable(userInfo.getCorrectTimes()).orElse(0);
			if (qScore != null && qScore > 0) {
				int nextCorrect = baseCorrect + 1;
				userBook.setCorrectTimes(nextCorrect);
				result.setCorrectTimes(nextCorrect);
				if (threshold > 0 && nextCorrect >= threshold) {
					userBook.setWrongTimes(0);
					result.setWrongTimes(0);
				}
			}
			else {
				int nextWrong = baseWrong + 1;
				userBook.setWrongTimes(nextWrong);
				userBook.setCorrectTimes(0);
				result.setWrongTimes(nextWrong);
				result.setCorrectTimes(0);
			}
			result.setQscore(qScore);
			if (request.getAnswerId() != null) {
				Answer answer = answerService.getOne(Wrappers.<Answer>lambdaQuery()
						.select(Answer::getId, Answer::getRepoId, Answer::getTempAnswer, Answer::getExamInfo)
						.eq(Answer::getId, request.getAnswerId())
						.eq(Answer::getCreateBy, SecurityContextUtils.getUserId()));
				if (answer == null || !Objects.equals(answer.getRepoId(), template.getRepoId())) {
					throw new AccessDeniedException("无权修改该答卷的练习记录");
				}
				LinkedHashMap tempAnswer = Optional.ofNullable(answer.getTempAnswer()).orElse(new LinkedHashMap());
				tempAnswer.putAll(request.getAnswer());
				answer.setTempAnswer(tempAnswer);
				AnswerExamInfo examInfo = Optional.ofNullable(answer.getExamInfo()).orElse(new AnswerExamInfo());
				LinkedHashMap<String, Double> questionScore = Optional.ofNullable(examInfo.getQuestionScore())
						.orElse(new LinkedHashMap<>());
				examInfo.setQuestionScore(questionScore);
				questionScore.put(request.getTemplateId(), qScore);
				answer.setExamInfo(examInfo);
				answerService.updateById(answer);
			}
		}
		else if (noteProvided && existingUserBook == null) {
			Template template = templateService.getReadableTemplate(request.getTemplateId());
			userBook.setRepoId(template.getRepoId());
			userBook.setName(template.getName());
			userBook.setType(BOOK_TYPE_WRONG);
		}
		if (userBook.getId() != null) {
			userBookService.updateById(userBook);
		}
		else {
			userBookService.save(userBook);
		}
		return result;
	}

}
