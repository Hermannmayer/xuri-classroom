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

/** 题库标签字典：候选池、待确认审核与合并 */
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
			@RequestParam(required = false) String keyword) {
		return repoTagService.listView(status, keyword);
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

	/** 按方案同步到题目：合并、删除、重打标签 */
	@PostMapping("/organize/apply")
	@PreAuthorize("hasAuthority('repo:update')")
	public Map<String, Object> applyOrganize(@RequestBody RepoTagOrganizeView plan) {
		return Map.of("affectedQuestions", repoTagOrganizeService.apply(plan));
	}
}
