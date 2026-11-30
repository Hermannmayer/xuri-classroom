package cn.surveyking.server.api;

import cn.surveyking.server.domain.dto.PreviewView;
import cn.surveyking.server.preview.PreviewService;
import lombok.RequiredArgsConstructor;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.core.io.Resource;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.nio.charset.StandardCharsets;

/** 预览入口：给出文件该用哪种方式预览，并为表格类文件提供可直接放进 iframe 的服务端渲染 HTML */
@RestController
@RequestMapping("${api.prefix}/file/preview")
@RequiredArgsConstructor
public class PreviewApi {

	private static final MediaType HTML_MEDIA_TYPE = MediaType.parseMediaType("text/html;charset=UTF-8");

	private static final String HTML_CONTENT_SECURITY_POLICY = "default-src 'none'; style-src 'unsafe-inline'; img-src data:";

	private final PreviewService previewService;

	/** 返回该文件的预览方式与地址；文件不存在或无权限时由实现抛异常 */
	@GetMapping("/{id}")
	@PreAuthorize("hasAuthority('file:detail')")
	public PreviewView describe(@PathVariable("id") String id) {
		return previewService.describe(id);
	}

	/** 表格类文件的服务端渲染结果；不支持的格式回 404，HTML 用 Resource 承载以绕开全局 ApiResponse 包装 */
	@GetMapping("/{id}/html")
	@PreAuthorize("hasAuthority('file:detail')")
	public ResponseEntity<Resource> renderHtml(@PathVariable("id") String id) {
		String html = previewService.renderHtml(id);
		if (html == null) {
			return ResponseEntity.notFound().build();
		}
		return ResponseEntity.ok().contentType(HTML_MEDIA_TYPE)
				.header("Content-Security-Policy", HTML_CONTENT_SECURITY_POLICY)
				.header("X-Content-Type-Options", "nosniff")
				.body(new ByteArrayResource(html.getBytes(StandardCharsets.UTF_8)));
	}

}
