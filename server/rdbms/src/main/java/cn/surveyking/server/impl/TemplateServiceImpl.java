package cn.surveyking.server.impl;

import cn.surveyking.server.core.common.PaginationResponse;
import cn.surveyking.server.core.constant.TagCategoryEnum;
import cn.surveyking.server.core.uitls.ContextHelper;
import cn.surveyking.server.core.uitls.RichTextSanitizer;
import cn.surveyking.server.core.uitls.SecurityContextUtils;
import cn.surveyking.server.domain.dto.*;
import cn.surveyking.server.domain.mapper.TemplateViewMapper;
import cn.surveyking.server.domain.model.Repo;
import cn.surveyking.server.domain.model.RepoPartner;
import cn.surveyking.server.domain.model.Tag;
import cn.surveyking.server.domain.model.Template;
import cn.surveyking.server.domain.model.User;
import cn.surveyking.server.domain.model.UserBook;
import cn.surveyking.server.mapper.TagMapper;
import cn.surveyking.server.mapper.TemplateMapper;
import cn.surveyking.server.mapper.UserBookMapper;
import cn.surveyking.server.mapper.RepoMapper;
import cn.surveyking.server.mapper.RepoPartnerMapper;
import cn.surveyking.server.mapper.UserMapper;
import cn.surveyking.server.service.BaseService;
import cn.surveyking.server.service.FileRefService;
import cn.surveyking.server.service.FileService;
import cn.surveyking.server.service.ClassResourceService;
import cn.surveyking.server.service.TemplateService;
import cn.surveyking.server.service.UserDeptScopeService;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import tools.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import jakarta.validation.ValidationException;
import java.util.*;
import java.util.stream.Collectors;

import static org.apache.commons.lang3.StringUtils.isNotEmpty;
import static org.springframework.util.StringUtils.hasText;





@Service
@Transactional
@RequiredArgsConstructor
public class TemplateServiceImpl extends BaseService<TemplateMapper, Template> implements TemplateService {

	private final TemplateViewMapper templateViewMapper;

	private final RepoMapper repoMapper;


	private final ClassResourceService classResourceService;

	private final RepoPartnerMapper repoPartnerMapper;

	private final UserMapper userMapper;

	private final FileRefService fileRefService;

	private final ObjectMapper objectMapper;

	private final FileService fileService;

	private final UserBookMapper userBookMapper;

	private final TagMapper tagMapper;

	@Override
	public PaginationResponse<TemplateView> listTemplate(TemplateQuery query) {
		if (query.getRepoId() != null) {
			assertReadableRepo(query.getRepoId());
		}
		List<String> taggedTemplateIds = listTaggedTemplateIds(query.getRepoId(), query.getTag());
		if (!query.getTag().isEmpty() && taggedTemplateIds.isEmpty()) {
			return new PaginationResponse<>(0L, Collections.emptyList());
		}
		Page<Template> templatePage = pageByQuery(query, Wrappers.<Template>lambdaQuery()
				.like(isNotEmpty(query.getName()), Template::getName, query.getName())
				.eq(query.getQuestionType() != null, Template::getQuestionType, query.getQuestionType())

				.ne(query.getQuestionType() == null, Template::getQuestionType, SurveySchema.QuestionType.Survey)
				.in(!query.getCategories().isEmpty(), Template::getCategory, query.getCategories())
				.eq(query.getRepoId() != null, Template::getRepoId, query.getRepoId())
				.eq(query.getMode() != null, Template::getMode, query.getMode())
				.in(!query.getTag().isEmpty(), Template::getId, taggedTemplateIds)
				.in(!query.getChapter().isEmpty(), Template::getChapter, query.getChapter())
				.in(!query.getDifficulty().isEmpty(), Template::getDifficulty, query.getDifficulty())
				.like(hasText(query.getKeyword()), Template::getName, query.getKeyword())
				.eq(query.getShared() != null, Template::getShared, query.getShared())
				.eq(query.getShared() != null && query.getShared() == 0, Template::getCreateBy,
						SecurityContextUtils.getUserId())
				.eq(query.getShared() == null && query.getRepoId() == null, Template::getCreateBy,
						SecurityContextUtils.getUserId())
				.orderByAsc(Template::getPriority).orderByAsc(Template::getSerialNo).orderByAsc(Template::getId));
		return new PaginationResponse<>(templatePage.getTotal(),
				templatePage.getRecords().stream().map(templateViewMapper::toView).collect(Collectors.toList()));
	}

	@Override
	public String addTemplate(TemplateRequest request) {
		if (request.getRepoId() != null) {
			assertManageRepo(request.getRepoId());
		}
		RichTextSanitizer.sanitizeSchema(request.getTemplate());
		Template template = templateViewMapper.fromRequest(request);
		save(template);
		syncTemplateRefs(template.getRepoId(), template.getTemplate());
		return template.getId();
	}

	@Override
	public void batchAddTemplate(List<TemplateRequest> templateRequests) {
		templateRequests.stream().map(TemplateRequest::getRepoId).filter(Objects::nonNull).distinct()
				.forEach(this::assertManageRepo);
		templateRequests.forEach(request -> {
			RichTextSanitizer.sanitizeSchema(request.getTemplate());
			fillChapterAndDifficulty(request);
		});
		List<Template> templates = templateViewMapper.fromRequest(templateRequests);
		saveBatch(templates);
		templates.forEach(template -> syncTemplateRefs(template.getRepoId(), template.getTemplate()));
	}

	/** 章节/难度以题目 schema 为准回填到实体列（列表筛选/组卷要用） */
	private void fillChapterAndDifficulty(TemplateRequest request) {
		SurveySchema schema = request.getTemplate();
		if (schema != null) {
			if (!hasText(request.getChapter()) && hasText(schema.getChapter())) {
				request.setChapter(schema.getChapter());
			}
			if (!hasText(request.getDifficulty()) && hasText(schema.getDifficulty())) {
				request.setDifficulty(schema.getDifficulty());
			}
		}
	}

	@Override
	public void batchUpdateTemplate(List<TemplateRequest> templateRequests) {
		if (templateRequests == null || templateRequests.isEmpty()) {
			return;
		}
		Map<String, Template> existingById = new HashMap<>();
		Set<String> gcRepoIds = new LinkedHashSet<>();
		for (TemplateRequest request : templateRequests) {
			Template existing = getById(request.getId());
			assertTemplateUpdateAllowed(existing, request);
			existingById.put(request.getId(), existing);
			RichTextSanitizer.sanitizeSchema(request.getTemplate());
			fillChapterAndDifficulty(request);
		}
		List<Template> templates = templateViewMapper.fromRequest(templateRequests);
		updateBatchById(templates);
		for (TemplateRequest request : templateRequests) {
			Template existing = existingById.get(request.getId());
			String repoId = request.getRepoId() != null ? request.getRepoId()
					: existing == null ? null : existing.getRepoId();
			Set<String> oldRefs = existing == null ? Collections.emptySet() : extractFileRefIds(existing.getTemplate());
			Set<String> newRefs = extractFileRefIds(request.getTemplate());
			syncTemplateRefs(repoId, request.getTemplate());
			if (repoId != null && oldRefs.stream().anyMatch(id -> !newRefs.contains(id))) {
				gcRepoIds.add(repoId);
			}
		}
		gcRepoIds.forEach(this::gcRepoRefs);
	}

	@Override
	public void batchPatchTemplate(TemplateBatchRequest request) {
		List<String> ids = request.getIds() == null ? Collections.emptyList()
				: request.getIds().stream().filter(TemplateServiceImpl::hasTextId).distinct().collect(Collectors.toList());
		if (ids.isEmpty()) {
			return;
		}
		List<Template> templates = listByIds(ids);
		if (templates.size() != ids.size()) {
			throw new AccessDeniedException("模板不存在或无权修改");
		}
		for (Template template : templates) {
			assertManageTemplate(template);
			if (request.getTag() != null) {
				List<String> merged = new ArrayList<>();
				if (!Boolean.FALSE.equals(request.getAppendTag()) && template.getTag() != null) {
					Collections.addAll(merged, template.getTag());
				}
				for (String tag : request.getTag()) {
					if (hasText(tag) && !merged.contains(tag)) {
						merged.add(tag.trim());
					}
				}
				template.setTag(merged.toArray(new String[0]));
			}
			if (request.getDifficulty() != null) {
				template.setDifficulty(request.getDifficulty().trim());
			}
			if (request.getScore() != null) {
				SurveySchema schema = template.getTemplate() == null ? new SurveySchema() : template.getTemplate();
				SurveySchema.Attribute attribute = schema.getAttribute() == null ? new SurveySchema.Attribute()
						: schema.getAttribute();
				attribute.setExamScore(request.getScore());
				schema.setAttribute(attribute);
				template.setTemplate(schema);
			}
		}
		updateBatchById(templates);
	}

	private static boolean hasTextId(String id) {
		return id != null && !id.trim().isEmpty();
	}

	@Override
	public void updateTemplate(TemplateRequest request) {
		Template existing = getById(request.getId());
		assertTemplateUpdateAllowed(existing, request);
		RichTextSanitizer.sanitizeSchema(request.getTemplate());
		updateById(templateViewMapper.fromRequest(request));
		String repoId = request.getRepoId() != null ? request.getRepoId() : existing == null ? null : existing.getRepoId();
		Set<String> oldRefs = existing == null ? Collections.emptySet() : extractFileRefIds(existing.getTemplate());
		Set<String> newRefs = extractFileRefIds(request.getTemplate());
		syncTemplateRefs(repoId, request.getTemplate());
		if (oldRefs.stream().anyMatch(id -> !newRefs.contains(id))) {
			gcRepoRefs(repoId);
		}
	}

	private void syncTemplateRefs(String repoId, SurveySchema schema) {
		if (repoId == null || schema == null) {
			return;
		}
		SurveySchema snapshot = schema.deepCopy();
		runAfterCommitQuietly(() -> {
			fileRefService.syncHtml("repo", repoId, objectMapper.writeValueAsString(snapshot));
			fileService.syncFileQuestionRefs("repo", repoId, snapshot);
		});
	}

	private Set<String> extractFileRefIds(SurveySchema schema) {
		if (schema == null) {
			return Collections.emptySet();
		}
		Set<String> ids = new LinkedHashSet<>();
		try {
			String json = objectMapper.writeValueAsString(schema);
			java.util.regex.Matcher matcher = java.util.regex.Pattern
					.compile("/api/public/preview/([A-Za-z0-9_-]{1,64})").matcher(json);
			while (matcher.find()) {
				ids.add(matcher.group(1));
			}
		}
		catch (Exception ignored) {
		}
		if (schema.getAttribute() != null && schema.getAttribute().getFileIds() != null) {
			ids.addAll(schema.getAttribute().getFileIds());
		}
		return ids;
	}

	@Override
	public void deleteTemplate(TemplateRequest request) {
		List<String> templateIds = request.getIds() == null ? Collections.emptyList() : request.getIds().stream()
				.filter(hasTextId -> hasText(hasTextId)).distinct().collect(Collectors.toList());
		List<Template> templates = templateIds.isEmpty() ? Collections.emptyList() : listByIds(templateIds);
		if (templates.size() != templateIds.size()) {
			throw new AccessDeniedException("模板不存在或无权删除");
		}
		templates.forEach(this::assertManageTemplate);
		Set<String> repoIds = templates.stream()
				.filter(t -> t.getRepoId() != null && !extractFileRefIds(t.getTemplate()).isEmpty())
				.map(Template::getRepoId).collect(Collectors.toSet());
		if (!templateIds.isEmpty()) {
			removeBatchByIds(templateIds);
		}
		repoIds.forEach(this::gcRepoRefs);
	}

	private void gcRepoRefs(String repoId) {
		if (repoId == null) {
			return;
		}
		runAfterCommitQuietly(() -> {
			List<Template> remaining = list(Wrappers.<Template>lambdaQuery().eq(Template::getRepoId, repoId));
			StringBuilder html = new StringBuilder();
			remaining.forEach(template -> {
				if (template.getTemplate() != null) {
					try {
						html.append(objectMapper.writeValueAsString(template.getTemplate()));
					}
					catch (tools.jackson.core.JacksonException ignored) {

					}
				}
			});
			fileService.replaceOwnerRefs("repo", repoId, html.toString());
			remaining.forEach(template -> fileService.syncFileQuestionRefs("repo", repoId, template.getTemplate()));
		});
	}

	/** 文件引用同步放到事务提交后执行，避免下游 @Transactional 抛异常把外层事务标为 rollbackOnly */
	private void runAfterCommitQuietly(Runnable action) {
		Runnable safe = () -> {
			try {
				action.run();
			}
			catch (Exception ignored) {

			}
		};
		if (TransactionSynchronizationManager.isSynchronizationActive()) {
			TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
				@Override
				public void afterCommit() {
					safe.run();
				}
			});
		}
		else {
			safe.run();
		}
	}

	@Override
	public Map<String, List<TemplateView>> selectTemplate(SelectTemplateRequest request) {
		RepoServiceImpl repoService = ContextHelper.getBean(RepoServiceImpl.class);
		List<Repo> repos = repoService.list(Wrappers.<Repo>lambdaQuery().eq(Repo::getMode, request.getMode().name())
				.and(x -> x.eq(Repo::getShared, 1).or(y -> y.eq(Repo::getCreateBy, SecurityContextUtils.getUserId()))));
		Map<String, List<TemplateView>> result = new LinkedHashMap<>();
		repos.forEach(repo -> {
			List<TemplateView> templateViews = templateViewMapper
					.toView(list(Wrappers.<Template>lambdaQuery().eq(Template::getRepoId, repo.getId())));
			result.put(repo.getName(), templateViews);
		});
		return result;
	}

	public Set<String> listTemplateCategories(CategoryQuery query) {
		QueryWrapper<Template> queryWrapper = new QueryWrapper<>();
		queryWrapper.select("DISTINCT category");
		queryWrapper.like(hasText(query.getName()), "category", query.getName());
		queryWrapper.eq("shared", query.getShared());
		queryWrapper.eq(Objects.equals(query.getShared(), 0), "create_by", SecurityContextUtils.getUserId());
		queryWrapper.eq("question_type", query.getQuestionType());
		return list(queryWrapper).stream().filter(x -> x != null).map(x -> x.getCategory()).collect(Collectors.toSet());
	}

	@Override
	public Set<String> getTags(TagQuery query) {
		boolean repoScoped = hasText(query.getRepoId());
		if (repoScoped) {
			assertReadableRepo(query.getRepoId());
		}
		Set<String> tags = new LinkedHashSet<>();
		list(Wrappers.<Template>lambdaQuery().select(Template::getTag)
				.eq(repoScoped, Template::getRepoId, query.getRepoId())
				.eq(query.getQuestionType() != null, Template::getQuestionType, query.getQuestionType())
				.eq(!repoScoped && query.getQuestionType() == null, Template::getQuestionType,
						SurveySchema.QuestionType.Survey)
				.eq(!repoScoped && query.getShared() != null, Template::getShared, query.getShared())
				.eq(!repoScoped && query.getShared() != null && query.getShared() == 0, Template::getCreateBy,
						SecurityContextUtils.getUserId())
				.and(!repoScoped && query.getShared() == null, w -> w.eq(Template::getShared, 1)
						.or().eq(Template::getCreateBy, SecurityContextUtils.getUserId())))
				.forEach(template -> {
					if (template.getTag() != null) {
						Arrays.stream(template.getTag()).filter(tag -> hasText(tag)).map(String::trim)
								.forEach(tags::add);
					}
				});
		return tags;
	}

	@Override
	public TemplateView getTemplate(TemplateQuery query) {
		Template template = this.getById(query.getId());
		assertReadableTemplate(template);
		TemplateView templateView = templateViewMapper.toView(template);
		SurveySchema schema = template.getTemplate();
		schema.setId(query.getId());

		List<UserBook> userBooks = userBookMapper.selectList(Wrappers.<UserBook>lambdaQuery()
				.eq(UserBook::getTemplateId, query.getId()).eq(UserBook::getCreateBy, SecurityContextUtils.getUserId())
				.orderByDesc(UserBook::getUpdateAt).orderByDesc(UserBook::getCreateAt));
		userBooks.stream().filter(x -> hasText(x.getNote())).findFirst()
				.ifPresent(x -> templateView.setNote(x.getNote()));
		userBooks.stream().filter(x -> Objects.equals(x.getType(), UserBookServiceImpl.BOOK_TYPE_WRONG)).findFirst()
				.ifPresent(x -> {
					templateView.setCorrectTimes(x.getCorrectTimes());
					templateView.setWrongTimes(x.getWrongTimes());
				});
		return templateView;
	}

	@Override
	public List<TemplateView> batchGetTemplates(List<String> ids) {
		if (ids == null || ids.isEmpty()) {
			return Collections.emptyList();
		}
		List<String> normalized = ids.stream().filter(TemplateServiceImpl::hasTextId).map(String::trim)
				.distinct().limit(200).collect(Collectors.toList());
		if (normalized.isEmpty()) {
			return Collections.emptyList();
		}
		List<Template> templates = listByIds(normalized);
		templates.forEach(this::assertReadableTemplate);
		return templateViewMapper.toView(templates);
	}

	private void assertReadableTemplate(Template template) {
		if (template == null) {
			throw new ValidationException("模板不存在");
		}
		if (Objects.equals(template.getShared(), 1)
				|| Objects.equals(template.getCreateBy(), SecurityContextUtils.getUserId())
				|| (template.getRepoId() != null && isReadableRepo(template.getRepoId()))) {
			return;
		}
		throw new ValidationException("没有权限访问该模板");
	}

	/** 列表页用它在打开之前就把「练这题」置灰 */
	public String unreadableReason(String templateId) {
		if (templateId == null || templateId.isBlank()) {
			return "记录里没有题目 id";
		}
		Template template = getById(templateId);
		if (template == null) {
			return "题目已从题库删除（可能是在试卷里现编、未入库的题）";
		}
		if (Objects.equals(template.getShared(), 1) || Objects.equals(template.getCreateBy(), SecurityContextUtils.getUserId())
				|| (template.getRepoId() != null && isReadableRepo(template.getRepoId()))) {
			return null;
		}
		return "题库已取消分配或不在开放时间内";
	}

	Template getReadableTemplate(String templateId) {
		Template template = getById(templateId);
		assertReadableTemplate(template);
		return template;
	}

	/** 非抛异常版读取：供外层事务内回退读取使用，避免抛异常触发 rollbackOnly 污染外层事务 */
	Template findReadableTemplate(String templateId) {
		if (!hasText(templateId)) {
			return null;
		}
		Template template = getById(templateId);
		if (template == null) {
			return null;
		}
		if (Objects.equals(template.getShared(), 1)
				|| Objects.equals(template.getCreateBy(), SecurityContextUtils.getUserId())
				|| (template.getRepoId() != null && isReadableRepo(template.getRepoId()))) {
			return template;
		}
		return null;
	}

	private void assertManageTemplate(Template template) {
		if (template == null) {
			throw new AccessDeniedException("模板不存在或无权修改");
		}
		if (Objects.equals(template.getCreateBy(), SecurityContextUtils.getUserId())) {
			return;
		}
		if (template.getRepoId() != null) {
			assertManageRepo(template.getRepoId());
			return;
		}
		throw new AccessDeniedException("模板不存在或无权修改");
	}

	private void assertTemplateUpdateAllowed(Template template, TemplateRequest request) {
		assertManageTemplate(template);
		if (request.getRepoId() != null && !Objects.equals(request.getRepoId(), template.getRepoId())) {
			assertManageRepo(request.getRepoId());
		}
	}

	private void assertManageRepo(String repoId) {
		Repo repo = repoMapper.selectById(repoId);
		if (repo != null && (SecurityContextUtils.isAdmin()
				|| Objects.equals(repo.getCreateBy(), SecurityContextUtils.getUserId()) || isEditPartner(repoId))) {
			return;
		}
		throw new AccessDeniedException("无权管理该题库的模板");
	}

	private boolean isEditPartner(String repoId) {
		String userId = SecurityContextUtils.getUserId();
		return repoPartnerMapper.selectCount(Wrappers.<RepoPartner>lambdaQuery().eq(RepoPartner::getRepoId, repoId)
				.and(w -> w.isNull(RepoPartner::getAccessLevel).or().ge(RepoPartner::getAccessLevel, 2))
				.and(w -> w.eq(RepoPartner::getUserId, userId).or().apply(
						"dept_id IS NOT NULL AND dept_id IN (" + UserDeptScopeService.DEPT_SCOPE_SQL + ")",
						userId))) > 0;
	}

	private void assertReadableRepo(String repoId) {
		if (!isReadableRepo(repoId)) {
			throw new AccessDeniedException("无权访问该题库的模板");
		}
	}

	private boolean isReadableRepo(String repoId) {
		Repo repo = repoMapper.selectById(repoId);
		String userId = SecurityContextUtils.getUserId();
		User current = userMapper.selectById(userId);

		if (current != null && "student".equals(current.getUserType())) {
			return repo != null && classResourceService.canStudentReadRepo(repoId);
		}

		return repo != null && (SecurityContextUtils.isAdmin() || Objects.equals(repo.getCreateBy(), userId)
				|| Boolean.TRUE.equals(repo.getShared())

				|| classResourceService.canStudentReadRepo(repoId)
				|| repoPartnerMapper.selectCount(Wrappers.<RepoPartner>lambdaQuery().eq(RepoPartner::getRepoId, repoId)
						.and(w -> w.eq(RepoPartner::getUserId, userId).or().apply(
								"dept_id IS NOT NULL AND dept_id IN (" + UserDeptScopeService.DEPT_SCOPE_SQL + ")",
								userId))) > 0);
	}

	/** 按标签名解析模板 id；repoId 非空时限定在该题库内 */
	public List<String> listTaggedTemplateIds(String repoId, Collection<String> tags) {
		if (tags == null || tags.isEmpty()) {
			return Collections.emptyList();
		}
		Set<String> names = tags.stream().filter(tag -> hasText(tag)).map(String::trim).collect(Collectors.toSet());
		if (names.isEmpty()) {
			return Collections.emptyList();
		}
		Set<String> ids = new LinkedHashSet<>();
		tagMapper.selectList(Wrappers.<Tag>lambdaQuery().select(Tag::getEntityId)
				.eq(Tag::getCategory, TagCategoryEnum.template.name()).in(Tag::getName, names)).forEach(tag -> {
					if (tag.getEntityId() != null) {
						ids.add(tag.getEntityId());
					}
				});
		list(Wrappers.<Template>lambdaQuery().select(Template::getId, Template::getTag)
				.eq(hasText(repoId), Template::getRepoId, repoId).isNotNull(Template::getTag))
				.forEach(template -> {
					if (hasAnyTag(template.getTag(), names)) {
						ids.add(template.getId());
					}
				});
		return new ArrayList<>(ids);
	}

	private static boolean hasAnyTag(String[] tags, Set<String> names) {
		if (tags == null) {
			return false;
		}
		for (String tag : tags) {
			if (tag != null && names.contains(tag.trim())) {
				return true;
			}
		}
		return false;
	}

}
