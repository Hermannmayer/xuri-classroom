package cn.surveyking.server.api;

import cn.surveyking.server.preview.PreviewService;
import lombok.AllArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.LinkedHashMap;
import java.util.Map;

/** 预览地址开关：sidecar 未部署时返回 enabled=false，前端回退到原下载接口 */
@RestController
@RequestMapping("${api.prefix}/file/preview")
@AllArgsConstructor
public class PreviewApi {

	private final PreviewService previewService;

	/** 查询某个文件的预览地址；不可预览时只返回 enabled=false */
	@GetMapping("/{id}")
	@PreAuthorize("hasAuthority('file:detail')")
	public ResponseEntity<Map<String, Object>> preview(@PathVariable("id") String id) {
		String url = previewService.isEnabled() ? previewService.buildPreviewUrl(id, null, null) : null;
		Map<String, Object> body = new LinkedHashMap<>();
		body.put("enabled", url != null);
		if (url != null) {
			body.put("url", url);
		}
		return ResponseEntity.ok(body);
	}

}
