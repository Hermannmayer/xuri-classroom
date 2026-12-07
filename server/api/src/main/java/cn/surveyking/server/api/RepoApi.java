package cn.surveyking.server.api;

import cn.surveyking.server.core.common.PaginationResponse;
import cn.surveyking.server.core.exception.ErrorCodeException;
import cn.surveyking.server.core.exception.InternalServerError;
import cn.surveyking.server.core.uitls.SecurityContextUtils;
import cn.surveyking.server.domain.dto.*;
import cn.surveyking.server.service.RepoPartnerService;
import cn.surveyking.server.service.RepoService;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import jakarta.validation.Valid;
import java.util.List;





@RequestMapping("${api.prefix}/repo")
@RequiredArgsConstructor
@RestController
public class RepoApi {

	private final RepoService repoService;

	private final RepoPartnerService repoPartnerService;


	private final cn.surveyking.server.service.ExportGuardService exportGuardService;





	@GetMapping("/list")
	@PreAuthorize("hasAnyAuthority('repo:list', 'exercise:list')")
	public PaginationResponse<RepoView> listRepo(RepoQuery query) {
		if (!SecurityContextUtils.hasAuthority("repo:list")) {
			query.setIsPractice(true);
			query.setMemberOnly(true);
		}
		return repoService.listRepo(query);
	}

	/** 题库分类/文件夹列表（**扁平**返回，前端按 path 拆 "/" 建树） */
	@GetMapping("/categories")
	@PreAuthorize("hasAuthority('repo:list') or hasRole('admin')")
	public List<RepoCategoryView> listRepoCategories() {
		return repoService.listRepoCategories();
	}

	/** 新建题库分类/文件夹（不挂题库也能建，用于先把目录搭出来） */
	@PostMapping("/categories/create")
	@PreAuthorize("hasAuthority('repo:create') or hasRole('admin')")
	public void createRepoCategory(@RequestBody RepoCategoryRequest request) {
		repoService.createRepoCategory(request);
	}

	/** 重命名分类/文件夹：分类登记表与题库归属的 path 前缀在同一个事务里一起换 */
	@PostMapping("/categories/rename")
	@PreAuthorize("hasAuthority('repo:create') or hasRole('admin')")
	public void renameRepoCategory(@RequestBody RepoCategoryRequest request) {
		repoService.renameRepoCategory(request);
	}

	/** 移动分类/文件夹：整棵子树与题库归属一起换到新的上级，不能移到自己或自己的子分类下 */
	@PostMapping("/categories/move")
	@PreAuthorize("hasAuthority('repo:create') or hasRole('admin')")
	public void moveRepoCategory(@RequestBody java.util.Map<String, String> body) {
		repoService.moveRepoCategory(body == null ? null : body.get("path"),
				body == null ? null : body.get("newParentPath"));
	}

	/** 删除空分类/文件夹：分类及其子分类下还有题库时拒绝，允许时连子分类登记行一起删 */
	@PostMapping("/categories/delete")
	@PreAuthorize("hasAuthority('repo:create') or hasRole('admin')")
	public void deleteRepoCategory(@RequestBody RepoCategoryRequest request) {
		repoService.deleteRepoCategory(request);
	}










	@PreAuthorize("hasAuthority('repo:report')")
	@GetMapping("/report")
	public RepoReportView report(@RequestParam String repoId) {
		return repoService.repoReport(repoId);
	}

	@GetMapping("/detail")

	@PreAuthorize("hasAnyAuthority('repo:detail','repo:questions:read')")
	public RepoView getRpo(@RequestParam String id) {
		return repoService.getRpo(id);
	}

	@PostMapping("/create")
	@PreAuthorize("hasAuthority('repo:create')")
	public void addRepo(@RequestBody @Valid RepoRequest request) {
		repoService.addRepo(request);
	}

	@PostMapping("/update")
	@PreAuthorize("hasAuthority('repo:update')")
	public void updateRepo(@RequestBody @Valid RepoRequest request) {
		repoService.updateRepo(request);
	}

	@PostMapping("/delete")
	@PreAuthorize("hasAuthority('repo:delete')")
	public void deleteRepo(@RequestBody RepoRequest request) {
		repoService.deleteRepo(request);
	}

	@GetMapping("/partner/list")
	@PreAuthorize("hasAuthority('repo:list')")
	public PaginationResponse<RepoPartnerView> listRepoPartner(RepoPartnerQuery query) {
		return repoPartnerService.listRepoPartner(query);
	}

	@PostMapping("/partner/create")
	@PreAuthorize("hasAuthority('repo:grant') or hasRole('admin')")
	public void addRepoPartner(@RequestBody RepoPartnerRequest request) {
		repoPartnerService.addRepoPartner(request);
	}

	@PostMapping("/partner/delete")
	@PreAuthorize("hasAuthority('repo:grant') or hasRole('admin')")
	public void deleteRepoPartner(@RequestBody RepoPartnerRequest request) {
		repoPartnerService.deleteRepoPartner(request);
	}

	/** 调整题库成员的授权级别（1 只读 / 2 可编辑 / 3 可授权） */
	@PostMapping("/partner/update")
	@PreAuthorize("hasAuthority('repo:grant') or hasRole('admin')")
	public void updateRepoPartner(@RequestBody RepoPartnerRequest request) {
		repoPartnerService.updateRepoPartner(request);
	}

	@PostMapping("/batchCreate")
	@PreAuthorize("hasAuthority('repo:create')")
	public void batchAddRepoTemplate(@RequestBody RepoTemplateRequest request) {
		repoService.batchAddRepoTemplate(request);
	}

	@PostMapping("/unbind")
	@PreAuthorize("hasAuthority('repo:update')")
	public void batchUnBindTemplate(@RequestBody RepoTemplateRequest request) {
		repoService.batchUnBindTemplate(request);
	}






	@PostMapping("/pick")

	@PreAuthorize("hasAnyAuthority('repo:detail','repo:book','repo:practice') or hasRole('admin')")
	public List<SurveySchema> pickQuestionFromRepo(@RequestBody List<ProjectSetting.RandomSurveyCondition> repos) {
		return repoService.pickQuestionFromRepo(repos);
	}

	@PostMapping("/import")

	// 两者差异是「能不能新建题库」，导入题目本身是同一个动作。
	@PreAuthorize("hasAuthority('template:import') or hasRole('admin')")
	public void importFromTemplate(RepoTemplateRequest request) {
		try {
			repoService.importFromTemplate(request);
			exportGuardService.record(cn.surveyking.server.service.ExportGuardService.IMPORT_REPO, request.getRepoId(),
					null, "导入题库");
		}
		catch (ErrorCodeException ex) {
			throw ex;
		}
		catch (Exception ex) {
			throw new InternalServerError(ex.getMessage() != null ? ex.getMessage() : "题库模板导入失败", ex);
		}
	}

	/** 把前端预览并勾选后的题目直接落进题库（不重新解析源文件） */
	@PostMapping("/import/questions")
	@PreAuthorize("hasAuthority('template:import') or hasRole('admin')")
	public void importQuestions(@RequestBody RepoQuestionImportRequest request) {
		try {
			repoService.importQuestions(request);
			exportGuardService.record(cn.surveyking.server.service.ExportGuardService.IMPORT_REPO,
					request == null ? null : request.getRepoId(), null,
					"导入题库：" + (request == null || request.getQuestions() == null ? 0
							: request.getQuestions().size()) + " 题");
		}
		catch (ErrorCodeException ex) {
			throw ex;
		}
		catch (Exception ex) {
			throw new InternalServerError(ex.getMessage() != null ? ex.getMessage() : "题库题目导入失败", ex);
		}
	}






	@GetMapping("/book/list")
	@PreAuthorize("hasAnyAuthority('repo:book','repo:practice')")
	public PaginationResponse<UserBookView> listUserBook(UserBookQuery query) {
		return repoService.listUserBook(query);
	}

	@GetMapping("/book/question")
	@PreAuthorize("hasAnyAuthority('repo:book','repo:practice')")
	public SurveySchema getUserBookQuestion(@RequestParam String id,
			@RequestParam(required = false) Boolean withAnswer) {
		return repoService.getUserBookQuestion(id, withAnswer);
	}

	@PostMapping("/book/create")
	@PreAuthorize("hasAuthority('repo:book')")
	public void createUserBook(@RequestBody UserBookRequest request) {
		repoService.createUserBook(request);
	}


	@GetMapping("/book/favorites")
	@PreAuthorize("hasAnyAuthority('repo:book','repo:practice')")
	public List<String> listFavorites() {
		return repoService.listFavoriteTemplateIds();
	}


	@PostMapping("/book/favorite")
	@PreAuthorize("hasAuthority('repo:book')")
	public boolean toggleFavorite(@RequestBody UserBookRequest request) {
		return repoService.toggleFavorite(request);
	}

	@PostMapping("/book/update")
	@PreAuthorize("hasAuthority('repo:book')")
	public UserBookView updateUserBook(@RequestBody UserBookRequest request) {
		return repoService.updateUserBook(request);
	}






	@PostMapping("/book/delete")
	@PreAuthorize("hasAuthority('repo:book')")
	public void deleteUserBook(@RequestBody UserBookRequest request) {
		repoService.deleteUserBook(request);
	}





	@GetMapping("/export")
	@PreAuthorize("hasAuthority('repo:export')")
	public void exportRepoQuestions(RepoRequest request,
			@RequestParam(value = "exportToken", required = false) String exportToken,
			@RequestParam(value = "exportPassword", required = false) String exportPassword) {


		if (exportToken != null && !exportToken.isEmpty()) {
			exportGuardService.assertTokenAllowed(exportToken);
		}
		else {
			exportGuardService.assertExportAllowed(exportPassword);
		}
		repoService.exportRepoQuestions(request);

		exportGuardService.record(cn.surveyking.server.service.ExportGuardService.EXPORT_REPO, request.getId(),
				request.getName(), "导出题库题目",
				cn.surveyking.server.service.ExportGuardService.repoExportScope(request));
	}

	/** 用导出密码换一次性导出令牌（密码只走请求体，不落日志/历史） */
	@PostMapping("/export/token")
	@PreAuthorize("hasAuthority('repo:export') or hasAuthority('answer:export')")
	public java.util.Map<String, Object> exportToken(@RequestBody(required = false) java.util.Map<String, String> body) {
		return exportGuardService.issueToken(body == null ? null : body.get("exportPassword"));
	}


}