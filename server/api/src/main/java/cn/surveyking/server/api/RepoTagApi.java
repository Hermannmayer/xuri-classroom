package cn.surveyking.server.api;

import cn.surveyking.server.domain.dto.RepoTagView;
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
}
