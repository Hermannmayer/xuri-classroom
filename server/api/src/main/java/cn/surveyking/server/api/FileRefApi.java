package cn.surveyking.server.api;

import cn.surveyking.server.domain.dto.FileRefView;
import cn.surveyking.server.service.FileRefService;
import cn.surveyking.server.service.FileService;
import lombok.AllArgsConstructor;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/** 文件引用查询接口：这个文件被哪个考试、题库或答卷引用 */
@RestController
@RequestMapping("${api.prefix}/file")
@AllArgsConstructor
public class FileRefApi {

	private final FileRefService fileRefService;

	private final FileService fileService;

	@GetMapping("/{id}/refs")
	@PreAuthorize("hasAuthority('file:detail')")
	public List<FileRefView> listRefs(@PathVariable("id") String id) {
		if (!fileService.canRead(id)) {
			throw new AccessDeniedException("无权限访问该文件");
		}
		return fileRefService.listRefs(id);
	}

}
