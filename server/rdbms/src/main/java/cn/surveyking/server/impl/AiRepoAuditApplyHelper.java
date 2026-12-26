// 题库 AI 体检建议的同步/异步写回、单题补丁应用与问题对象构造辅助。
package cn.surveyking.server.impl;

import cn.surveyking.server.ai.core.AiJobService;
import cn.surveyking.server.core.constant.ErrorCode;
import cn.surveyking.server.core.exception.ErrorCodeException;
import cn.surveyking.server.core.uitls.SecurityContextUtils;
import cn.surveyking.server.domain.dto.AiPaperCheckView;
import cn.surveyking.server.domain.dto.AiRepoAuditApplyRequest;
import cn.surveyking.server.domain.dto.AiRepoAuditView;
import cn.surveyking.server.domain.dto.SurveySchema;
import cn.surveyking.server.domain.dto.TemplateRequest;
import cn.surveyking.server.domain.dto.TemplateView;
import cn.surveyking.server.service.RepoService;
import cn.surveyking.server.service.TemplateService;
import lombok.extern.slf4j.Slf4j;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.util.CollectionUtils;
import org.springframework.util.StringUtils;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.function.Function;

@Slf4j
final class AiRepoAuditApplyHelper {

	private AiRepoAuditApplyHelper() {
	}

	static String applyAsync(AiRepoAuditApplyRequest request, RepoService repoService, AiJobService aiJobService,
			Function<String, TemplateView> readView, TemplateService templateService, int maxChapterChars,
			int maxAnalysisChars) {
		if (request == null || !StringUtils.hasText(request.getRepoId())) {
			throw new ErrorCodeException(ErrorCode.ValidationError, "请先选择要写回的题库");
		}
		String repoId = request.getRepoId().trim();
		repoService.getRpo(repoId);
		String userId = SecurityContextUtils.getUserId();
		var existing = aiJobService.listMine("repo_audit_apply", repoId, userId, 5);
		for (var job : existing) {
			Object st = job.get("status");
			if ("queued".equals(st) || "running".equals(st)) {
				Object existingJobId = job.get("jobId");
				if (existingJobId != null) {
					return String.valueOf(existingJobId);
				}
			}
		}
		List<AiRepoAuditView.Patch> patches = request.getPatches() == null ? List.of() : request.getPatches();
		Authentication auth = SecurityContextHolder.getContext().getAuthentication();
		String paramsJson = "{\"total\":" + patches.size() + "}";
		return aiJobService.submit("repo_audit_apply", repoId, userId, paramsJson, ctx -> {
			SecurityContextHolder.getContext().setAuthentication(auth);
			try {
				int total = patches.size();
				int succeeded = 0;
				int skipped = 0;
				int failed = 0;
				int done = 0;
				List<Map<String, String>> failures = new ArrayList<>();
				Set<String> handled = new HashSet<>();
				for (AiRepoAuditView.Patch patch : patches) {
					if (ctx.isCanceled()) {
						break;
					}
					done++;
					if (patch == null || !StringUtils.hasText(patch.getId())) {
						skipped++;
						continue;
					}
					String templateId = patch.getId().trim();
					if (!handled.add(templateId)) {
						skipped++;
						continue;
					}
					try {
						if (applyOne(repoId, templateId, patch, readView, templateService, maxChapterChars,
								maxAnalysisChars)) {
							succeeded++;
						}
						else {
							skipped++;
						}
					}
					catch (RuntimeException e) {
						failed++;
						Map<String, String> f = new LinkedHashMap<>();
						String errMsg = AiAssistSupport.messageOf(e);
						f.put("id", templateId);
						f.put("message", errMsg);
						f.put("reason", errMsg);
						failures.add(f);
					}
					if (done % 10 == 0 || done == total) {
						int pct = total <= 0 ? 100 : (int) Math.min(100, done * 100L / total);
						ctx.progress(pct);
					}
				}
				Map<String, Object> summary = new LinkedHashMap<>();
				summary.put("updated", succeeded);
				summary.put("succeeded", succeeded);
				summary.put("skipped", skipped);
				summary.put("failed", failed);
				summary.put("failures", failures);
				ctx.result(summary);
			}
			finally {
				SecurityContextHolder.clearContext();
			}
		});
	}

	static Map<String, Object> applyWithResult(AiRepoAuditApplyRequest request, RepoService repoService,
			Function<String, TemplateView> readView, TemplateService templateService, int maxChapterChars,
			int maxAnalysisChars) {
		if (request == null || !StringUtils.hasText(request.getRepoId())) {
			throw new ErrorCodeException(ErrorCode.ValidationError, "请先选择要写回的题库");
		}
		String repoId = request.getRepoId().trim();
		repoService.getRpo(repoId);
		Map<String, Object> summary = new LinkedHashMap<>();
		if (CollectionUtils.isEmpty(request.getPatches())) {
			summary.put("updated", 0);
			summary.put("succeeded", 0);
			summary.put("skipped", 0);
			summary.put("failed", 0);
			summary.put("failures", List.of());
			return summary;
		}
		int succeeded = 0;
		int skipped = 0;
		int failed = 0;
		List<Map<String, String>> failures = new ArrayList<>();
		RuntimeException firstFailure = null;
		Set<String> handled = new HashSet<>();
		for (AiRepoAuditView.Patch patch : request.getPatches()) {
			if (patch == null || !StringUtils.hasText(patch.getId())) {
				skipped++;
				continue;
			}
			String templateId = patch.getId().trim();
			if (!handled.add(templateId)) {
				skipped++;
				continue;
			}
			try {
				if (applyOne(repoId, templateId, patch, readView, templateService, maxChapterChars,
						maxAnalysisChars)) {
					succeeded++;
				}
				else {
					skipped++;
				}
			}
			catch (RuntimeException e) {
				failed++;
				if (firstFailure == null) {
					firstFailure = e;
				}
				String msg = AiAssistSupport.messageOf(e);
				failures.add(Map.of("id", templateId, "message", msg));
				log.warn("题库体检：写回失败 templateId={}, {}", templateId, msg);
			}
		}
		if (succeeded == 0 && firstFailure != null) {
			if (firstFailure instanceof ErrorCodeException || firstFailure instanceof AccessDeniedException) {
				throw firstFailure;
			}
			throw new ErrorCodeException(ErrorCode.ValidationError,
					"没有更新任何题目：" + AiAssistSupport.messageOf(firstFailure));
		}
		log.info("题库体检写回完成: repoId={}, patches={}, succeeded={}, skipped={}, failed={}", repoId,
				request.getPatches().size(), succeeded, skipped, failed);
		summary.put("updated", succeeded);
		summary.put("succeeded", succeeded);
		summary.put("skipped", skipped);
		summary.put("failed", failed);
		summary.put("failures", failures);
		return summary;
	}

	static boolean applyOne(String repoId, String templateId, AiRepoAuditView.Patch patch,
			Function<String, TemplateView> readView, TemplateService templateService, int maxChapterChars,
			int maxAnalysisChars) {
		TemplateView current = readView.apply(templateId);
		if (current == null) {
			throw new ErrorCodeException(ErrorCode.ValidationError, "题目不存在、已被删除，或题面为空");
		}
		if (!Objects.equals(repoId, current.getRepoId())) {
			throw new ErrorCodeException(ErrorCode.ValidationError, "这道题不属于该题库，已跳过");
		}
		SurveySchema schema = current.getTemplate();
		if (schema == null) {
			throw new ErrorCodeException(ErrorCode.ValidationError, "题目题面为空，请先在题库里重新保存一次");
		}
		String difficulty = AiRepoAuditHelper.toColumnDifficulty(patch.getDifficulty());
		String chapter = AiRepoAuditHelper.truncate(patch.getChapter(), maxChapterChars);
		List<String> tags = AiRepoAuditHelper.cleanTags(patch.getTags());
		String analysis = AiRepoAuditHelper.truncate(patch.getAnalysis(), maxAnalysisChars);

		boolean columnDifficultyChanged = StringUtils.hasText(difficulty)
				&& !difficulty.equals(AiRepoAuditHelper.trimToNull(current.getDifficulty()));
		boolean schemaDifficultyChanged = StringUtils.hasText(difficulty)
				&& !difficulty.equals(AiRepoAuditHelper.trimToNull(schema.getDifficulty()));
		boolean columnChapterChanged = StringUtils.hasText(chapter)
				&& !chapter.equals(AiRepoAuditHelper.trimToNull(current.getChapter()));
		boolean schemaChapterChanged = StringUtils.hasText(chapter)
				&& !chapter.equals(AiRepoAuditHelper.trimToNull(schema.getChapter()));
		boolean columnTagsChanged = tags != null && !AiRepoAuditSchemaSupport.sameTags(current.getTag(), tags);
		boolean schemaTagsChanged = tags != null
				&& !AiRepoAuditSchemaSupport.sameTags(AiRepoAuditSchemaSupport.schemaTags(schema), tags);
		boolean analysisChanged = StringUtils.hasText(analysis)
				&& !analysis.equals(AiRepoAuditSchemaSupport.currentAnalysis(schema));
		if (!columnDifficultyChanged && !schemaDifficultyChanged && !columnChapterChanged && !schemaChapterChanged
				&& !columnTagsChanged && !schemaTagsChanged && !analysisChanged) {
			return false;
		}

		SurveySchema next = schema;
		if (schemaDifficultyChanged) {
			next.setDifficulty(difficulty);
		}
		if (schemaChapterChanged) {
			next.setChapter(chapter);
		}
		if (schemaTagsChanged) {
			next.setTags(new ArrayList<>(tags));
		}
		if (analysisChanged) {
			SurveySchema.Attribute attribute = next.getAttribute() == null ? new SurveySchema.Attribute()
					: next.getAttribute();
			attribute.setExamAnalysis(analysis);
			next.setAttribute(attribute);
		}
		TemplateRequest update = new TemplateRequest();
		update.setId(templateId);
		if (columnDifficultyChanged) {
			update.setDifficulty(difficulty);
		}
		if (columnChapterChanged) {
			update.setChapter(chapter);
		}
		if (columnTagsChanged) {
			update.setTag(tags.toArray(new String[0]));
		}
		update.setTemplate(next);
		templateService.updateTemplate(update);
		return true;
	}

	static AiPaperCheckView.Issue issue(String kind, String severity, String templateId, String message,
			String suggestion) {
		AiPaperCheckView.Issue issue = new AiPaperCheckView.Issue();
		issue.setKind(kind);
		issue.setSeverity(severity);
		List<String> ids = new ArrayList<>(1);
		ids.add(templateId);
		issue.setQuestionIds(ids);
		issue.setMessage(message);
		issue.setSuggestion(suggestion);
		return issue;
	}

}
