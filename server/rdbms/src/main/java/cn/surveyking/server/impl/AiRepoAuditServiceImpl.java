package cn.surveyking.server.impl;

import cn.surveyking.server.ai.core.AiCompletion;
import cn.surveyking.server.ai.core.AiJobService;
import cn.surveyking.server.ai.core.AiRequest;
import cn.surveyking.server.core.common.PaginationResponse;
import cn.surveyking.server.core.constant.ErrorCode;
import cn.surveyking.server.core.exception.ErrorCodeException;
import cn.surveyking.server.core.uitls.SchemaHelper;
import cn.surveyking.server.core.uitls.SecurityContextUtils;
import cn.surveyking.server.domain.dto.AiPaperCheckView;
import cn.surveyking.server.domain.dto.AiRepoAuditApplyRequest;
import cn.surveyking.server.domain.dto.AiRepoAuditRequest;
import cn.surveyking.server.domain.dto.AiRepoAuditView;
import cn.surveyking.server.domain.dto.RepoView;
import cn.surveyking.server.domain.dto.SurveySchema;
import cn.surveyking.server.domain.dto.TemplateBatchRequest;
import cn.surveyking.server.domain.dto.TemplateQuery;
import cn.surveyking.server.domain.dto.TemplateRequest;
import cn.surveyking.server.domain.dto.TemplateView;
import cn.surveyking.server.service.AiRepoAuditService;
import cn.surveyking.server.service.AiUsageService;
import cn.surveyking.server.service.RepoService;
import cn.surveyking.server.service.TemplateService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.util.CollectionUtils;
import org.springframework.util.StringUtils;
import tools.jackson.databind.JsonNode;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;



































@Service
@RequiredArgsConstructor
@Slf4j
public class AiRepoAuditServiceImpl implements AiRepoAuditService {


	private static final String PROMPT_AUDIT = "repo-audit";


	private static final String PROMPT_DUP = "repo-audit-dup";


	private static final int DEFAULT_LIMIT = 40;




	private static final int BATCH_SIZE = 20;

	/** 并行跑几批：模型服务有限流，压在 3 比较稳；调大只会让请求一起被拒 */
	private static final int AUDIT_PARALLEL = 3;


	private static final int MAX_SCAN_TEMPLATES = 1000;


	private static final int SCAN_PAGE_SIZE = 200;


	private static final int MAX_DUP_GROUPS = 30;


	private static final int DUP_BATCH_SIZE = 8;


	private static final int MAX_TITLE_CHARS = 400;


	private static final int MAX_OPTION_CHARS = 400;


	private static final int MAX_ANALYSIS_CHARS = 200;


	private static final int MAX_CHAPTER_CHARS = 40;


	private static final int MAX_TAG_COUNT = 5;


	private static final int MAX_TAG_CHARS = 20;


	private static final int MAX_REASON_CHARS = 200;


	private static final int MAX_PATCH_TITLE_CHARS = 60;


	private static final int MAX_DUP_COMPARE_CHARS = 300;


	private static final int MIN_DUP_TITLE = 8;


	private static final double NEAR_DUP_THRESHOLD = 0.82D;


	private static final double MIN_DUPLICATE_SIMILARITY = 0.6D;


	private static final String DIFFICULTY_EASY = "easy";

	private static final String DIFFICULTY_MEDIUM = "medium";

	private static final String DIFFICULTY_HARD = "hard";


	private static final Set<SurveySchema.QuestionType> CHOICE_TYPES = Set.of(SurveySchema.QuestionType.Radio,
			SurveySchema.QuestionType.Checkbox, SurveySchema.QuestionType.Judge,
			SurveySchema.QuestionType.Select);


	private static final Set<SurveySchema.QuestionType> BLANK_TYPES = Set.of(SurveySchema.QuestionType.FillBlank,
			SurveySchema.QuestionType.MultipleBlank, SurveySchema.QuestionType.Textarea,
			SurveySchema.QuestionType.HorzBlank);

	private final AiAssistSupport support;

	private final AiJobService aiJobService;

	private final RepoService repoService;

	private final TemplateService templateService;

	private final cn.surveyking.server.service.RepoTagService repoTagService;

	/** ====== ① 体检（异步） ====== */

	@Override
	public String audit(AiRepoAuditRequest request) {
		if (request == null || !StringUtils.hasText(request.getRepoId())) {
			throw new ErrorCodeException(ErrorCode.ValidationError, "请先选择要体检的题库");
		}
		String repoId = request.getRepoId().trim();


		RepoView repo = repoService.getRpo(repoId);
		if (repo == null) {
			throw new ErrorCodeException(ErrorCode.ValidationError, "题库不存在或已被删除");
		}
		// 不再写死上限：用户选了「全部」就真的全跑；只在没传时用默认值。
		// 上限交给 AI 配额与用户自己的选择，避免「选了全部却只处理 120 题」的误导。
		// limit 语义：不传 = 后端默认；<=0 = 用户明确选了「全部」，不设上限；
		// 正数 = 用户指定的题数。之前「全部」传的是 null，被当成没传回退成 40，
		// 于是扫了 1000 题却只处理 40 题。
		int limit = request.getLimit() == null ? DEFAULT_LIMIT
				: request.getLimit() <= 0 ? Integer.MAX_VALUE : request.getLimit();
		boolean includeAnalysis = !Boolean.FALSE.equals(request.getIncludeAnalysis());
		boolean includeDuplicates = !Boolean.FALSE.equals(request.getIncludeDuplicates());
		List<String> templateIds = request.getTemplateIds() == null ? List.of()
				: request.getTemplateIds().stream().filter(StringUtils::hasText).map(String::trim).distinct().toList();
		String chapter = StringUtils.hasText(request.getChapter()) ? request.getChapter().trim() : null;
		String userId = SecurityContextUtils.getUserId();
		if (includeAnalysis || includeDuplicates) {

			support.assertQuota(userId);
		}
		boolean skipFilled = Boolean.TRUE.equals(request.getSkipFilled());
		Options options = new Options(repoId, repo.getName(), chapter, templateIds, limit, includeAnalysis,
				includeDuplicates, skipFilled, userId);


		Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
		String paramsJson = null;
		try {
			paramsJson = support.json().writeValueAsString(options);
		}
		catch (Exception ignored) {
		}
		return aiJobService.submit(AiUsageService.SCENE_REPO_AUDIT, repoId, userId, paramsJson, context -> {
			SecurityContextHolder.getContext().setAuthentication(authentication);
			try {
				run(context, options);
			}
			finally {
				SecurityContextHolder.clearContext();
			}
		});
	}

	@jakarta.annotation.PostConstruct
	public void registerRetryHandler() {
		aiJobService.registerRetryHandler(AiUsageService.SCENE_REPO_AUDIT, (context, paramsJson, ownerId) -> {
			Options options = support.json().readValue(paramsJson, Options.class);
			run(context, options);
		});
	}

	/** 任务体：选题 → 确定性检查 → 逐批补全建议 → 查重 → 出结果 */
	private void run(AiJobService.JobContext context, Options options) {
		context.progress(5);
		Scan scan = loadCandidates(context, options);
		List<Candidate> candidates = scan.items();
		AiRepoAuditView view = new AiRepoAuditView();
		view.setChecked(Integer.valueOf(candidates.size()));
		if (candidates.isEmpty()) {
			view.setSummary(StringUtils.hasText(options.chapter())
					? "「" + repoName(options) + "」的「" + options.chapter() + "」章节里没有可体检的题目"
					: "「" + repoName(options) + "」里没有可体检的题目（题库为空，或题目都已被删除）");
			context.progress(99);
			context.result(view);
			return;
		}
		Stats stats = Stats.of(candidates);
		context.progress(20);

		checkStructure(candidates, view);
		context.progress(30);
		int failedBatches = 0;
		if (options.includeAnalysis()) {
			List<AiRepoAuditView.Patch> patches = new ArrayList<>();
			failedBatches = collectPatches(context, options, candidates, patches, view.getBatchErrors());
			view.setPatches(patches);
		}
		context.progress(85);
		if (options.includeDuplicates()) {
			view.setDuplicates(detectDuplicates(candidates, options.userId(), view.getBatchErrors()));
		}
		context.progress(95);
		view.setSummary(summarize(options, view, stats, failedBatches, scan.truncated()));
		context.progress(99);
		context.result(view);
		log.info("AI 题库体检完成: repoId={}, checked={}, issues={}, patches={}, duplicates={}, failedBatches={}",
				options.repoId(), view.getChecked(), view.getIssues().size(), view.getPatches().size(),
				view.getDuplicates().size(), failedBatches);
	}

	/** ====== 选题：显式指定 → 按章节 → 按「缺什么」排优先级 ====== */

	private Scan loadCandidates(AiJobService.JobContext context, Options options) {
		Set<String> wanted = new LinkedHashSet<>(options.templateIds());
		if (!wanted.isEmpty()) {

			List<Candidate> picked = new ArrayList<>();
			int index = 0;
			for (String templateId : wanted) {
				context.progress(Math.min(14, 4 + 10 * index / Math.max(1, wanted.size())));
				index++;
				TemplateView template;
				try {
					template = readView(templateId);
				}
				catch (RuntimeException e) {
					log.warn("题库体检：读取题目失败 templateId={}, {}", templateId, AiAssistSupport.messageOf(e));
					continue;
				}
				Candidate candidate = template == null ? null : toCandidate(template);
				if (candidate == null) {
					continue;
				}

				if (!Objects.equals(options.repoId(), template.getRepoId())) {
					continue;
				}

				if (StringUtils.hasText(options.chapter()) && !options.chapter().equals(candidate.chapter())) {
					continue;
				}
				if (!options.needsAudit(candidate)) {
					continue;
				}
				picked.add(candidate);
				if (picked.size() >= options.limit()) {
					break;
				}
			}
			return new Scan(picked, false);
		}

		TemplateQuery query = new TemplateQuery();
		query.setRepoId(options.repoId());
		query.setPageSize(Integer.valueOf(SCAN_PAGE_SIZE));
		if (StringUtils.hasText(options.chapter())) {
			query.setChapter(List.of(options.chapter()));
		}
		List<Candidate> scanned = new ArrayList<>();
		boolean truncated = false;
		int page = 0;
		while (scanned.size() < MAX_SCAN_TEMPLATES) {
			query.setCurrent(Integer.valueOf(++page));
			PaginationResponse<TemplateView> result;
			try {

				result = templateService.listTemplate(query);
			}
			catch (RuntimeException e) {
				log.warn("题库体检：读取题目列表失败 repoId={}, {}", options.repoId(), AiAssistSupport.messageOf(e));
				break;
			}
			if (result == null || CollectionUtils.isEmpty(result.getList())) {
				break;
			}
			List<TemplateView> items = result.getList();
			for (TemplateView item : items) {
				Candidate candidate = toCandidate(item);
				// 跳过已填好的题，避免重复消耗模型调用
				if (candidate != null && options.needsAudit(candidate)) {
					scanned.add(candidate);
				}
			}
			if (items.size() < SCAN_PAGE_SIZE) {
				break;
			}
		}

		truncated = scanned.size() >= MAX_SCAN_TEMPLATES;
		if (scanned.size() > MAX_SCAN_TEMPLATES) {
			scanned = new ArrayList<>(scanned.subList(0, MAX_SCAN_TEMPLATES));
		}


		scanned.sort(Comparator.comparingInt(Candidate::priority));
		if (scanned.size() > options.limit()) {
			return new Scan(new ArrayList<>(scanned.subList(0, options.limit())), truncated);
		}
		return new Scan(scanned, truncated);
	}

	/** 列表页的一行 → 体检候选；题面 schema 缺失的脏数据直接跳过 */
	private Candidate toCandidate(TemplateView view) {
		if (view == null || !StringUtils.hasText(view.getId()) || view.getTemplate() == null) {
			return null;
		}
		SurveySchema schema = view.getTemplate();
		SurveySchema.QuestionType type = view.getQuestionType() == null ? schema.getType() : view.getQuestionType();

		if (type != null && SurveySchema.QuestionType.voidType().contains(type)) {
			return null;
		}
		if (schema.getType() == null && type != null) {
			schema.setType(type);
		}
		String title = SchemaHelper.trimHtmlTag(schema.getTitle());
		if (!StringUtils.hasText(title)) {
			title = SchemaHelper.trimHtmlTag(view.getName());
		}
		String chapter = currentChapter(view);
		String difficulty = currentDifficulty(view);
		String[] tag = view.getTag() == null ? schemaTags(schema) : view.getTag();
		int priority = !hasAnalysis(schema) ? 0
				: !StringUtils.hasText(difficulty) ? 1
				: !StringUtils.hasText(chapter) ? 2 : isEmptyTag(tag) ? 3 : 4;
		return new Candidate(view.getId(), title, schema, chapter, difficulty, tag, priority);
	}

	/** 按 id 读一道题（走 TemplateService 的读闸门）；题面 schema 为空的脏数据返回 null */
	private TemplateView readView(String templateId) {
		TemplateQuery query = new TemplateQuery();
		query.setId(templateId);
		try {
			return templateService.getTemplate(query);
		}
		catch (NullPointerException e) {


			log.warn("题目题面为空（schema 缺失），跳过：templateId={}", templateId);
			return null;
		}
	}

	/** ====== 确定性检查（不花 token） ====== */

	private void checkStructure(List<Candidate> candidates, AiRepoAuditView view) {
		for (int index = 0; index < candidates.size(); index++) {
			Candidate candidate = candidates.get(index);
			SurveySchema schema = candidate.schema();
			String label = "第 " + (index + 1) + " 题"
					+ (StringUtils.hasText(candidate.title())
							? "「" + AiAssistSupport.oneLine(candidate.title(), 20) + "」"
							: "");
			if (!StringUtils.hasText(candidate.title())) {
				view.getIssues().add(issue("format", "blocker", candidate.id(), label + "题干为空",
						"补上题干，或者直接删除这道题"));
			}
			SurveySchema.QuestionType type = schema.getType();
			if (type == null) {
				view.getIssues().add(issue("format", "blocker", candidate.id(), label + "没有题型",
						"重新选择题型后再保存"));
				continue;
			}
			if (CHOICE_TYPES.contains(type)) {
				boolean hasOptions = !CollectionUtils.isEmpty(schema.getChildren());
				if (!hasOptions && CollectionUtils.isEmpty(schema.getDataSource())) {
					view.getIssues().add(issue("format", "blocker", candidate.id(),
							label + "是" + typeLabel(type) + "，但没有选项",
							"重新编辑选项：选择题必须有选项子题，否则考生看不到任何可选内容"));
				}
				else if (!hasOptions) {
					view.getIssues().add(issue("format", "blocker", candidate.id(),
							label + "只有选项列表、没有选项子题",
							"重新保存一次题目，让选项子题与选项列表对齐（判分读的是选项子题）"));
				}
				else if (schema.getChildren().size() < 2) {
					view.getIssues().add(issue("format", "warning", candidate.id(), label + "只有 1 个选项",
							"补足至少 2 个选项，否则组卷后无法作答"));
				}
				if (!hasCorrectOption(schema) && !hasAttributeAnswer(schema)) {
					view.getIssues().add(issue("no_answer", "blocker", candidate.id(), label + "没有标注正确答案",
							"在选项上勾选正确答案，否则组卷后无法自动判分"));
				}
				continue;
			}
			if (BLANK_TYPES.contains(type)) {
				if (CollectionUtils.isEmpty(schema.getChildren())) {
					view.getIssues().add(issue("no_answer", "blocker", candidate.id(), label + "缺少标准答案",
							"补上参考答案（填空题的答案存在空位上）"));
				}
				else if (!hasCorrectOption(schema) && !hasAttributeAnswer(schema)) {
					view.getIssues().add(issue("no_answer", "blocker", candidate.id(), label + "的参考答案为空",
							"补上参考答案，否则组卷后无法自动判分"));
				}
			}
		}
	}



	/** 逐批调模型补全建议；返回「模型没给出结果的批数」 */
	private int collectPatches(AiJobService.JobContext context, Options options, List<Candidate> candidates,
			List<AiRepoAuditView.Patch> patches, List<AiRepoAuditView.BatchError> batchErrors) {
		Map<String, Candidate> byId = new LinkedHashMap<>();
		for (Candidate candidate : candidates) {
			byId.put(candidate.id(), candidate);
		}
		String chapters = joinChapters(candidates);
		// 候选池取全站已确认标签，而不是只从当前这批题里扫：
		// 只从本批题取会让模型看不到已有词表，只能不断发明新标签，几万题就变成几万个标签。
		String tags = joinTags(candidates, options.repoId());
		int batches = (candidates.size() + BATCH_SIZE - 1) / BATCH_SIZE;
		if (batches == 0) {
			return 0;
		}
		context.setTotalItems(candidates.size());

		java.util.concurrent.ExecutorService pool = aiJobService.getBatchExecutor();
		java.util.List<java.util.concurrent.Future<List<AiRepoAuditView.Patch>>> futures = new ArrayList<>();
		for (int index = 0; index < batches; index++) {
			int from = index * BATCH_SIZE;
			List<Candidate> batch = candidates.subList(from, Math.min(from + BATCH_SIZE, candidates.size()));
			futures.add(pool.submit(
					() -> askPatches(batch, byId, chapters, tags, options.repoId(), options.userId())));
		}
		int failed = 0;
		for (int index = 0; index < futures.size(); index++) {
			if (context.isCanceled()) {
				futures.forEach(future -> future.cancel(true));
				return failed;
			}
			int from = index * BATCH_SIZE;
			int batchSize = Math.min(from + BATCH_SIZE, candidates.size()) - from;
			try {
				patches.addAll(futures.get(index).get());
				context.incrementDone(batchSize);
			}
			catch (java.util.concurrent.ExecutionException e) {
				Throwable cause = e.getCause() == null ? e : e.getCause();
				if (cause instanceof ErrorCodeException code && isQuotaExceeded(code)) {
					futures.forEach(future -> future.cancel(true));
					throw code;
				}
				failed++;
				context.incrementFailed(batchSize);
				String errMsg = AiAssistSupport.messageOf(cause instanceof RuntimeException re ? re : e);
				AiRepoAuditView.BatchError batchError = new AiRepoAuditView.BatchError();
				batchError.setBatchIndex(index + 1);
				List<Candidate> failedSlice = candidates.subList(from, Math.min(from + BATCH_SIZE, candidates.size()));
				batchError.setTemplateIds(failedSlice.stream().map(Candidate::id).toList());
				if (cause instanceof cn.surveyking.server.ai.core.AiCallException aiEx
						&& aiEx.getAiErrorCode() != null) {
					batchError.setCode(aiEx.getAiErrorCode().name());
				}
				batchError.setMessage(errMsg);
				batchErrors.add(batchError);
				log.warn("题库体检：第 {} 批题目模型没给出结果：{}", index + 1, errMsg);
			}
			catch (InterruptedException e) {
				Thread.currentThread().interrupt();
				futures.forEach(future -> future.cancel(true));
				throw new ErrorCodeException(ErrorCode.ValidationError, "体检被中断，请重试");
			}
			context.progress(30 + 55 * (index + 1) / Math.max(1, batches));
		}
		return failed;
	}

	private List<AiRepoAuditView.Patch> askPatches(List<Candidate> batch, Map<String, Candidate> byId, String chapters,
			String tags, String repoId, String userId) {
		Map<String, String> vars = new LinkedHashMap<>();
		vars.put("questions", buildQuestions(batch));
		vars.put("chapters", chapters);
		vars.put("tags", tags);
		AiRequest request = AiRequest.builder().scene(AiUsageService.SCENE_REPO_AUDIT)
				.systemPrompt(support.prompts().render(PROMPT_AUDIT, vars))
				.userPrompt("请按上面的要求给出这批题目的补全建议，只输出 JSON。").temperature(Double.valueOf(0.3D))
				.jsonMode(true).maxTokens(Integer.valueOf(3500))
				.background(true).build();
		AiCompletion completion = support.call(AiUsageService.SCENE_REPO_AUDIT, userId, request, true);
		return parsePatches(completion == null ? null : completion.getText(), byId, batch, repoId, userId);
	}

	private String buildQuestions(List<Candidate> batch) {
		return AiRepoAuditDupHelper.buildQuestions(batch, MAX_TITLE_CHARS);
	}

	private List<AiRepoAuditView.Patch> parsePatches(String json, Map<String, Candidate> byId,
			List<Candidate> batch, String repoId, String userId) {
		JsonNode root = support.readJson(json, "AI 题库体检");
		JsonNode array = root == null ? null : (root.isArray() ? root : root.path("patches"));
		List<AiRepoAuditView.Patch> patches = new ArrayList<>();
		if (array == null || !array.isArray()) {
			return patches;
		}
		Set<String> allowed = new HashSet<>();
		for (Candidate candidate : batch) {
			allowed.add(candidate.id());
		}
		for (JsonNode node : array) {
			Candidate candidate = null;
			JsonNode idxNode = node.path("idx");
			if (idxNode.isInt() || idxNode.isLong()) {
				int idx = idxNode.asInt(0);
				if (idx >= 1 && idx <= batch.size()) {
					candidate = batch.get(idx - 1);
				}
			}
			if (candidate == null) {
				String id = text(node, "id");
				if (id != null && allowed.contains(id)) {
					candidate = byId.get(id);
				}
			}
			if (candidate == null) {
				continue;
			}
			AiRepoAuditView.Patch patch = new AiRepoAuditView.Patch();
			patch.setId(candidate.id());
			patch.setTitle(AiAssistSupport.plainTitle(candidate.title(), MAX_PATCH_TITLE_CHARS));
			patch.setDifficulty(normalizeDifficulty(text(node, "difficulty")));
			patch.setChapter(truncate(text(node, "chapter"), MAX_CHAPTER_CHARS));
			patch.setAnalysis(truncate(text(node, "analysis"), MAX_ANALYSIS_CHARS));
			List<String> tags = readTags(node.path("tags"));
			if (!CollectionUtils.isEmpty(tags)) {
				// 标签统一过一遍字典：已有的复用原名（避免「无菌操作」「无菌 操作」并存），
				// 没有的按 pending 建进字典，人工确认前不会被当成候选词继续扩散。
				List<String> registered = registerTags(tags, repoId, userId);
				if (!CollectionUtils.isEmpty(registered) && !sameTags(candidate.tag(), registered)) {
					patch.setTags(registered);
				}
			}
			patch.setReason(truncate(text(node, "reason"), MAX_REASON_CHARS));
			if (patch.getDifficulty() == null && patch.getChapter() == null && patch.getAnalysis() == null
					&& CollectionUtils.isEmpty(patch.getTags())) {

				continue;
			}
			patches.add(patch);
		}
		return patches;
	}

	/** ====== 模型检查②：重复题 ====== */

	private List<AiRepoAuditView.Duplicate> detectDuplicates(List<Candidate> candidates, String userId,
			List<AiRepoAuditView.BatchError> batchErrors) {
		Map<String, Candidate> byId = new LinkedHashMap<>();
		for (Candidate candidate : candidates) {
			byId.put(candidate.id(), candidate);
		}
		List<DupGroup> groups = preScreen(candidates);
		if (groups.isEmpty()) {
			return List.of();
		}
		try {
			List<AiRepoAuditView.Duplicate> duplicates = new ArrayList<>();
			for (int from = 0; from < groups.size(); from += DUP_BATCH_SIZE) {
				List<DupGroup> batch = groups.subList(from, Math.min(from + DUP_BATCH_SIZE, groups.size()));
				duplicates.addAll(askDuplicates(batch, byId, userId));
			}
			return duplicates;
		}
		catch (RuntimeException e) {
			String msg = AiAssistSupport.messageOf(e);
			AiRepoAuditView.BatchError err = new AiRepoAuditView.BatchError();
			err.setBatchIndex(-1);
			if (e instanceof cn.surveyking.server.ai.core.AiCallException aiEx && aiEx.getAiErrorCode() != null) {
				err.setCode(aiEx.getAiErrorCode().name());
			}
			err.setMessage("AI 查重失败（已回退字面完全相同匹配）：" + msg);
			batchErrors.add(err);
			log.warn("题库体检：AI 查重失败，退化为字面完全相同：{}", msg);
			return literalDuplicates(groups);
		}
	}

	private List<DupGroup> preScreen(List<Candidate> candidates) {
		return AiRepoAuditDupHelper.preScreen(candidates, MIN_DUP_TITLE, MAX_DUP_GROUPS, NEAR_DUP_THRESHOLD);
	}

	private List<AiRepoAuditView.Duplicate> askDuplicates(List<DupGroup> batch, Map<String, Candidate> byId,
			String userId) {
		Map<String, String> vars = new LinkedHashMap<>();
		vars.put("pairs", buildPairs(batch));
		AiRequest request = AiRequest.builder().systemPrompt(support.prompts().render(PROMPT_DUP, vars))
				.userPrompt("请按上面的口径判断这些候选组是否重复，只输出 JSON。").temperature(Double.valueOf(0.1D))
				.background(true).build();
		AiCompletion completion = support.call(AiUsageService.SCENE_REPO_AUDIT, userId, request, true);
		return parseDuplicates(completion == null ? null : completion.getText(), byId);
	}

	private String buildPairs(List<DupGroup> batch) {
		return AiRepoAuditDupHelper.buildPairs(batch, MAX_TITLE_CHARS);
	}

	private List<AiRepoAuditView.Duplicate> parseDuplicates(String json, Map<String, Candidate> byId) {
		return AiRepoAuditDupHelper.parseDuplicates(json, byId, support, MAX_PATCH_TITLE_CHARS,
				MIN_DUPLICATE_SIMILARITY, MAX_REASON_CHARS);
	}

	private List<AiRepoAuditView.Duplicate> literalDuplicates(List<DupGroup> groups) {
		return AiRepoAuditDupHelper.literalDuplicates(groups, MAX_PATCH_TITLE_CHARS);
	}

	/** ====== ② 应用建议（同步） ====== */

	@Override
	public String applyAsync(AiRepoAuditApplyRequest request) {
		return AiRepoAuditApplyHelper.applyAsync(request, repoService, aiJobService, this::readView, templateService,
				MAX_CHAPTER_CHARS, MAX_ANALYSIS_CHARS);
	}

	@Override
	public int apply(AiRepoAuditApplyRequest request) {
		Map<String, Object> res = applyWithResult(request);
		return ((Number) res.getOrDefault("succeeded", 0)).intValue();
	}

	@Override
	public Map<String, Object> applyWithResult(AiRepoAuditApplyRequest request) {
		return AiRepoAuditApplyHelper.applyWithResult(request, repoService, this::readView, templateService,
				MAX_CHAPTER_CHARS, MAX_ANALYSIS_CHARS);
	}

	/** ====== 结果摘要 ====== */

	private String summarize(Options options, AiRepoAuditView view, Stats stats, int failedBatches, boolean truncated) {
		StringBuilder text = new StringBuilder();
		text.append("「").append(repoName(options)).append("」体检 ").append(view.getChecked()).append(" 题：缺解析 ")
				.append(stats.noAnalysis).append(" 题、缺难度 ").append(stats.noDifficulty).append(" 题、缺章节 ")
				.append(stats.noChapter).append(" 题、缺标签 ").append(stats.noTags).append(" 题");
		if (!view.getIssues().isEmpty()) {
			text.append("；结构性问题 ").append(view.getIssues().size()).append(" 处");
		}
		if (options.includeDuplicates()) {
			text.append("；疑似重复 ").append(view.getDuplicates().size()).append(" 组");
		}
		if (options.includeAnalysis()) {
			text.append("；给出补全建议 ").append(view.getPatches().size()).append(" 条");
		}
		else {
			text.append("；未启用 AI 补全（只做了结构与字面检查）");
		}
		if (failedBatches > 0) {
			text.append("；").append(failedBatches).append(" 批题目模型没给出结果，可稍后重试");
		}
		if (truncated) {
			text.append("；题库较大，本次只扫了前 ").append(MAX_SCAN_TEMPLATES).append(" 题，建议按章节分批体检");
		}
		text.append("。");
		return text.toString();
	}

	/** ====== 小工具 ====== */

	private static String repoName(Options options) {
		return StringUtils.hasText(options.repoName()) ? options.repoName() : "题库";
	}

	private static AiPaperCheckView.Issue issue(String kind, String severity, String templateId, String message,
			String suggestion) {
		return AiRepoAuditApplyHelper.issue(kind, severity, templateId, message, suggestion);
	}

	private static String typeLabel(SurveySchema.QuestionType type) {
		return AiRepoAuditSchemaSupport.typeLabel(type);
	}

	private static String optionsText(SurveySchema schema) {
		return AiRepoAuditSchemaSupport.optionsText(schema);
	}

	private static String answerText(SurveySchema schema) {
		return AiRepoAuditSchemaSupport.answerText(schema);
	}

	private static boolean hasCorrectOption(SurveySchema schema) {
		return AiRepoAuditSchemaSupport.hasCorrectOption(schema);
	}

	private static boolean hasAttributeAnswer(SurveySchema schema) {
		return AiRepoAuditSchemaSupport.hasAttributeAnswer(schema);
	}

	private static boolean hasAnalysis(SurveySchema schema) {
		return AiRepoAuditSchemaSupport.hasAnalysis(schema);
	}

	private static String currentAnalysis(SurveySchema schema) {
		return AiRepoAuditSchemaSupport.currentAnalysis(schema);
	}

	private static String currentChapter(TemplateView view) {
		return AiRepoAuditSchemaSupport.currentChapter(view);
	}

	private static String currentDifficulty(TemplateView view) {
		return AiRepoAuditSchemaSupport.currentDifficulty(view);
	}

	private static String[] schemaTags(SurveySchema schema) {
		return AiRepoAuditSchemaSupport.schemaTags(schema);
	}

	private static boolean isEmptyTag(String[] tag) {
		return AiRepoAuditSchemaSupport.isEmptyTag(tag);
	}

	private static List<String> tagList(String[] tag) {
		return AiRepoAuditSchemaSupport.tagList(tag);
	}

	private static boolean sameTags(String[] current, List<String> next) {
		return AiRepoAuditSchemaSupport.sameTags(current, next);
	}

	private static String joinChapters(List<Candidate> candidates) {
		Set<String> names = new LinkedHashSet<>();
		for (Candidate candidate : candidates) {
			if (StringUtils.hasText(candidate.chapter())) {
				names.add(candidate.chapter().trim());
			}
			if (names.size() >= 30) {
				break;
			}
		}
		return names.isEmpty() ? "（题库里还没有填过章节）" : String.join("、", names);
	}

	/** 把模型给的标签过一遍标签字典：已有复用原名，没有的新建为待确认；完全无效的丢弃 */
	private List<String> registerTags(List<String> raw, String repoId, String userId) {
		List<String> result = new java.util.ArrayList<>();
		for (String one : raw) {
			if (!StringUtils.hasText(one)) {
				continue;
			}
			String resolved;
			try {
				resolved = repoTagService.registerFromAi(repoId, one, true, userId);
			}
			catch (RuntimeException e) {
				log.warn("题库体检：标签入字典失败 {}，{}", one, AiAssistSupport.messageOf(e));
				resolved = one.trim();
			}
			if (resolved != null && !result.contains(resolved) && result.size() < MAX_TAG_COUNT) {
				result.add(resolved);
			}
		}
		return result;
	}

	private String joinTags(List<Candidate> candidates, String repoId) {
		Set<String> names = new LinkedHashSet<>();
		// 先放本批题目自己的标签（保证当前上下文里的词一定在候选里）
		for (Candidate candidate : candidates) {
			for (String tag : tagList(candidate.tag())) {
				if (StringUtils.hasText(tag)) {
					names.add(tag.trim());
				}
			}
			if (names.size() >= 60) {
				break;
			}
		}
		// 再补全站已确认的标签词典，让模型优先复用而不是另造新词
		try {
			names.addAll(repoTagService.candidateNames(repoId, 200, null));
		}
		catch (RuntimeException e) {
			log.warn("题库体检：读取标签候选失败 repoId={}, {}", repoId, AiAssistSupport.messageOf(e));
		}
		return names.isEmpty() ? "（题库里还没有标签）" : String.join("、", names);
	}

	private static String toColumnDifficulty(String value) {
		return AiRepoAuditHelper.toColumnDifficulty(value);
	}

	private static String normalizeDifficulty(String value) {
		return AiRepoAuditHelper.normalizeDifficulty(value);
	}

	private static String normalizeSuggestion(String value) {
		return AiRepoAuditHelper.normalizeSuggestion(value);
	}

	private static List<String> cleanTags(List<String> tags) {
		return AiRepoAuditHelper.cleanTags(tags);
	}

	private static List<String> readTags(JsonNode node) {
		return AiRepoAuditHelper.readTags(node);
	}

	private static String text(JsonNode node, String field) {
		return AiRepoAuditHelper.text(node, field);
	}

	private static String trimToNull(String value) {
		return AiRepoAuditHelper.trimToNull(value);
	}

	private static String truncate(String text, int max) {
		return AiRepoAuditHelper.truncate(text, max);
	}

	private static double clamp(double value, double min, double max) {
		return AiRepoAuditHelper.clamp(value, min, max);
	}

	private static double round2(double value) {
		return AiRepoAuditHelper.round2(value);
	}

	private static String normalize(String title) {
		return AiRepoAuditHelper.normalize(title);
	}

	private static double literalSimilarity(String a, String b) {
		return AiRepoAuditHelper.literalSimilarity(a, b);
	}

	private static String pairKey(String left, String right) {
		return AiRepoAuditHelper.pairKey(left, right);
	}

	private static boolean isQuotaExceeded(ErrorCodeException e) {
		return AiRepoAuditHelper.isQuotaExceeded(e);
	}




	private record Options(String repoId, String repoName, String chapter, List<String> templateIds, int limit,
			boolean includeAnalysis, boolean includeDuplicates, boolean skipFilled, String userId) {

		/**
		 * 这题还需要体检吗：勾了「补解析」时，已有解析的题跳过；只查重时不跳过
		 * （查重要跟其他题比对，跳过会让重复项漏判）。
		 */
		boolean needsAudit(Candidate candidate) {
			if (!skipFilled || !includeAnalysis) {
				return true;
			}
			SurveySchema schema = candidate.schema();
			String analysis = schema == null || schema.getAttribute() == null ? null
					: schema.getAttribute().getExamAnalysis();
			return !StringUtils.hasText(analysis);
		}
	}

	private record Scan(List<Candidate> items, boolean truncated) {
	}





	record Candidate(String id, String title, SurveySchema schema, String chapter, String difficulty,
			String[] tag, int priority) {
	}


	record DupGroup(List<Candidate> items, double similarity, boolean literalEqual) {
	}


	private static final class Stats {

		private int noAnalysis;

		private int noDifficulty;

		private int noChapter;

		private int noTags;

		private static Stats of(List<Candidate> candidates) {
			Stats stats = new Stats();
			for (Candidate candidate : candidates) {
				if (!hasAnalysis(candidate.schema())) {
					stats.noAnalysis++;
				}
				if (!StringUtils.hasText(candidate.difficulty())) {
					stats.noDifficulty++;
				}
				if (!StringUtils.hasText(candidate.chapter())) {
					stats.noChapter++;
				}
				if (isEmptyTag(candidate.tag())) {
					stats.noTags++;
				}
			}
			return stats;
		}

	}

}
