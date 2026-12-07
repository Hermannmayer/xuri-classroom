package cn.surveyking.server.api;

import cn.surveyking.server.domain.dto.FileFolderRequest;
import cn.surveyking.server.domain.dto.FileFolderTrashView;
import cn.surveyking.server.domain.dto.FolderDeleteResult;
import cn.surveyking.server.domain.dto.FileFolderView;
import cn.surveyking.server.service.FileFolderService;
import lombok.AllArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;

/** 文件柜目录接口：读树要 file:list，增删改移要 file:folder */
@RestController
@RequestMapping("${api.prefix}/file/folder")
@AllArgsConstructor
public class FileFolderApi {

	private final FileFolderService fileFolderService;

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

}
