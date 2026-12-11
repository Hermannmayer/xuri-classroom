package cn.surveyking.server.api;

import cn.surveyking.server.core.common.PaginationResponse;
import cn.surveyking.server.domain.dto.*;
import cn.surveyking.server.service.TemplateService;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.Set;







@RestController
@RequestMapping("${api.prefix}/template")
@RequiredArgsConstructor
public class TemplateApi {

	private final TemplateService templateService;

	@GetMapping("/list")

	// 不再把 repo:book（错题本）当成「能看题库题目」。
	@PreAuthorize("hasAnyAuthority('template:list','repo:detail','repo:questions:read') or hasRole('admin')")
	public PaginationResponse<TemplateView> listQuestionTemplate(TemplateQuery query) {
		return templateService.listTemplate(query);
	}

	/** 练习专用：只允许 repo:practice，单页最多 20 题；不暴露题库浏览能力 */
	@GetMapping("/practiceList")
	@PreAuthorize("hasAuthority('repo:practice') or hasRole('admin')")
	public PaginationResponse<TemplateView> practiceList(TemplateQuery query) {
		if (query.getRepoId() == null || query.getRepoId().trim().isEmpty()) {
			throw new IllegalArgumentException("练习必须指定题库");
		}
		query.setPageSize(Math.min(Math.max(query.getPageSize(), 1), 20));
		return templateService.listTemplate(query);
	}

	@GetMapping("/get")
	@PreAuthorize("hasAuthority('template:list')")
	public TemplateView getTemplate(TemplateQuery query) {
		return templateService.getTemplate(query);
	}

	@PostMapping("/batchGet")
	@PreAuthorize("hasAuthority('template:list')")
	public java.util.List<TemplateView> batchGetTemplates(@RequestBody TemplateRequest request) {
		return templateService.batchGetTemplates(request == null ? java.util.List.of() : request.getIds());
	}

	@PostMapping("/create")
	@PreAuthorize("hasAuthority('template:create')")
	public String addTemplate(@RequestBody TemplateRequest template) {
		return templateService.addTemplate(template);
	}

	@PostMapping("/update")
	@PreAuthorize("hasAuthority('template:update')")
	public void updateTemplate(@RequestBody TemplateRequest template) {
		templateService.updateTemplate(template);
	}

	@PostMapping("/batchUpdate")
	@PreAuthorize("hasAuthority('template:update')")
	public void batchUpdateTemplate(@RequestBody TemplateBatchRequest request) {
		templateService.batchPatchTemplate(request);
	}

	@PostMapping("/delete")
	@PreAuthorize("hasAuthority('template:delete')")
	public void deleteTemplate(@RequestBody TemplateRequest request) {
		templateService.deleteTemplate(request);
	}






	@GetMapping("/listCategory")
	@PreAuthorize("hasAuthority('template:list')")
	public Set<String> listTemplateCategories(CategoryQuery query) {
		return templateService.listTemplateCategories(query);
	}






	@GetMapping("/listTag")
	@PreAuthorize("hasAuthority('template:list')")
	public Set<String> getTags(TagQuery query) {
		return templateService.getTags(query);
	}

}
