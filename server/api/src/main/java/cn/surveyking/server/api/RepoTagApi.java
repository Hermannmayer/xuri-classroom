package cn.surveyking.server.api;

import cn.surveyking.server.domain.dto.RepoTagOrganizeView;
import cn.surveyking.server.domain.dto.RepoTagView;
import cn.surveyking.server.service.RepoTagOrganizeService;
import cn.surveyking.server.service.RepoTagService;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

/** 题库标签字典：全局通用 + 题库独立双层管理、分组、低频清理与 AI 整理 */
@RestController
@RequestMapping("/api/repo/tag")
@RequiredArgsConstructor
public class RepoTagApi {

	private final RepoTagService repoTagService;

	private final RepoTagOrganizeService repoTagOrganizeService;

	private final cn.surveyking.server.ai.core.AiJobService aiJobService;

	@GetMapping("/list")
	@PreAuthorize("hasAuthority('repo:list')")
	public List<RepoTagView> list(@RequestParam(required = false) String status,
			@RequestParam(required = false) String keyword,
			@RequestParam(required = false, defaultValue = "all") String scope,
			@RequestParam(required = false) String repoId,
			@RequestParam(required = false) String groupName,
			@RequestParam(required = false) Integer maxUseCount) {
		return repoTagService.listView(status, keyword, scope, repoId, groupName, maxUseCount);
	}

	@PostMapping("/approve")
	@PreAuthorize("hasAuthority('repo:update')")
	public void approve(@RequestBody Map<String, List<String>> body) {
		repoTagService.approve(body == null ? null : body.get("ids"));
	}

	@PostMapping("/merge")
	@PreAuthorize("hasAuthority('repo:update')")
	public Map<String, Object> merge(@RequestBody Map<String, String> body) {
		int moved = repoTagService.merge(body.get("fromId"), body.get("toId"));
		return Map.of("movedQuestions", moved);
	}

	@PostMapping("/rename")
	@PreAuthorize("hasAuthority('repo:update')")
	public void rename(@RequestBody Map<String, String> body) {
		repoTagService.renameTag(body.get("id"), body.get("name"));
	}

	@PostMapping("/group")
	@PreAuthorize("hasAuthority('repo:update')")
	public void setGroup(@RequestBody Map<String, Object> body) {
		if (body == null) {
			return;
		}
		@SuppressWarnings("unchecked")
		List<String> ids = (List<String>) body.get("ids");
		String groupName = body.get("groupName") == null ? null : String.valueOf(body.get("groupName"));
		repoTagService.setGroup(ids, groupName);
	}

	@PostMapping("/promote-global")
	@PreAuthorize("hasAuthority('repo:update')")
	public Map<String, Object> promoteGlobal(@RequestBody Map<String, List<String>> body) {
		int promoted = repoTagService.promoteToGlobal(body == null ? null : body.get("ids"));
		return Map.of("promoted", promoted);
	}

	@PostMapping("/delete-low-freq")
	@PreAuthorize("hasAuthority('repo:update')")
	public Map<String, Object> deleteLowFreq(@RequestBody Map<String, Object> body) {
		if (body == null) {
			return Map.of("deleted", 0);
		}
		@SuppressWarnings("unchecked")
		List<String> ids = (List<String>) body.get("ids");
		int maxUseCount = body.get("maxUseCount") instanceof Number n ? n.intValue() : 3;
		return Map.of("deleted", repoTagService.batchDeleteLowFreq(ids, maxUseCount));
	}

	@PostMapping("/cleanup-unused")
	@PreAuthorize("hasAuthority('repo:update')")
	public Map<String, Object> cleanupUnused(@RequestBody(required = false) Map<String, String> body) {
		String scope = body == null ? "all" : body.getOrDefault("scope", "all");
		String repoId = body == null ? null : body.get("repoId");
		return Map.of("deleted", repoTagService.cleanupUnused(scope, repoId));
	}

	/** AI 整理：提交后台任务，立即返回 jobId；方案用 GET /api/ai/paper/job/{jobId} 取 */
	@PostMapping("/organize/propose")
	@PreAuthorize("hasAuthority('repo:update')")
	public Map<String, String> propose(@RequestBody(required = false) Map<String, String> body) {
		String repoId = body == null ? null : body.get("repoId");
		return Map.of("jobId", repoTagOrganizeService.propose(repoId));
	}

	/** 我发起的标签整理任务：页面关掉再打开时靠它找回还在跑的那一个 */
	@GetMapping("/organize/jobs")
	@PreAuthorize("hasAuthority('repo:update')")
	public Object organizeJobs() {
		return aiJobService.listMine(cn.surveyking.server.service.AiUsageService.SCENE_REPO_AUDIT,
				cn.surveyking.server.core.uitls.SecurityContextUtils.getUserId(), 5);
	}

	/** 按方案同步到题目：合并、删除、重打标签、写入分组 */
	@PostMapping("/organize/apply")
	@PreAuthorize("hasAuthority('repo:update')")
	public Map<String, Object> applyOrganize(@RequestBody RepoTagOrganizeView plan) {
		return Map.of("affectedQuestions", repoTagOrganizeService.apply(plan));
	}

}
