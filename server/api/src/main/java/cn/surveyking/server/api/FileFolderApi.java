package cn.surveyking.server.api;

import cn.surveyking.server.domain.dto.FileFolderRequest;
import cn.surveyking.server.domain.dto.FileFolderTrashView;
import cn.surveyking.server.domain.dto.FolderDeleteResult;
import cn.surveyking.server.domain.dto.FileFolderView;
import cn.surveyking.server.service.FileFolderAclService;
import cn.surveyking.server.service.FileFolderService;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

/** 文件柜目录接口：读树要 file:list，增删改移要 file:folder */
@RestController
@RequestMapping("${api.prefix}/file/folder")
@RequiredArgsConstructor
public class FileFolderApi {

	private final FileFolderService fileFolderService;

	@Autowired(required = false)
	private FileFolderAclService fileFolderAclService;

	@GetMapping("/tree")
	@PreAuthorize("hasAuthority('file:list')")
	public List<FileFolderView> tree() {
		return fileFolderService.tree();
	}

	@PostMapping("/create")
	@PreAuthorize("hasAuthority('file:folder')")
	public FileFolderView create(@RequestBody FileFolderRequest request) {
		return fileFolderService.create(request);
	}

	@PutMapping("/update")
	@PreAuthorize("hasAuthority('file:folder')")
	public FileFolderView update(@RequestBody FileFolderRequest request) {
		return fileFolderService.update(request);
	}

	@PostMapping("/move")
	@PreAuthorize("hasAuthority('file:folder')")
	public void move(@RequestParam("id") String id,
			@RequestParam(value = "newParentId", required = false) String newParentId) {
		fileFolderService.move(id, newParentId);
	}

	/** 回收站里的目录：自己建的；管理员看全部 */
	@GetMapping("/trash")
	@PreAuthorize("hasAuthority('file:folder')")
	public List<FileFolderTrashView> trash() {
		return fileFolderService.listTrash();
	}

	@PostMapping("/restore")
	@PreAuthorize("hasAuthority('file:folder')")
	public void restore(@RequestParam("id") String id) {
		fileFolderService.restore(id);
	}

	@PostMapping("/purge")
	@PreAuthorize("hasAuthority('file:folder')")
	public void purge(@RequestParam("id") String id) {
		fileFolderService.purge(id);
	}

	/** 删除目录：连同子目录一起删，里面的文件进回收站；返回删除数量 */
	@PostMapping("/delete")
	@PreAuthorize("hasAuthority('file:folder')")
	public FolderDeleteResult delete(@RequestParam("id") String id) {
		return fileFolderService.delete(id);
	}

	@GetMapping("/{id}/acl")
	@PreAuthorize("hasAnyAuthority('file:folder','file:manage') or hasRole('admin')")
	public List<Map<String, Object>> listAcl(@PathVariable("id") String id) {
		return fileFolderAclService != null ? fileFolderAclService.listGrants(id) : List.of();
	}

	@PostMapping("/{id}/acl")
	@PreAuthorize("hasAnyAuthority('file:folder','file:manage') or hasRole('admin')")
	public Map<String, Object> saveAcl(@PathVariable("id") String id, @RequestBody Map<String, Object> body) {
		if (fileFolderAclService == null) {
			throw new IllegalStateException("文件夹授权服务未就绪");
		}
		String subjectType = body.get("subjectType") == null ? "" : String.valueOf(body.get("subjectType"));
		String subjectId = body.get("subjectId") == null ? "" : String.valueOf(body.get("subjectId"));
		String permission = body.get("permission") == null ? "read" : String.valueOf(body.get("permission"));
		boolean inherit = !(body.get("inheritChildren") instanceof Boolean b) || b;
		return fileFolderAclService.saveGrant(id, subjectType, subjectId, permission, inherit, null);
	}

	@DeleteMapping("/{id}/acl/{aclId}")
	@PreAuthorize("hasAnyAuthority('file:folder','file:manage') or hasRole('admin')")
	public Map<String, Object> deleteAcl(@PathVariable("id") String id, @PathVariable("aclId") String aclId) {
		if (fileFolderAclService != null) {
			fileFolderAclService.deleteGrant(id, aclId);
		}
		return Map.of("ok", true);
	}

}
