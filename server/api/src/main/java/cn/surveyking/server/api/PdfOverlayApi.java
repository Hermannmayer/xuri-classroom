// PDF 底图可视化套打接口：管理端底图上传/页图预览/试打预览/批量导出，以及公开填写页原件预览。
package cn.surveyking.server.api;

import cn.surveyking.server.core.annotation.EnableDataPerm;
import cn.surveyking.server.domain.dto.DownloadQuery;
import cn.surveyking.server.domain.dto.ProjectSetting;
import cn.surveyking.server.impl.PdfOverlayServiceImpl;
import lombok.RequiredArgsConstructor;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.core.io.Resource;
import org.springframework.http.CacheControl;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Map;

@RestController
@RequiredArgsConstructor
@RequestMapping("${api.prefix}")
public class PdfOverlayApi {

	private final PdfOverlayServiceImpl pdfOverlayService;

	@PostMapping("/answer/pdf-overlay/upload")
	@PreAuthorize("hasAuthority('project:update')")
	@EnableDataPerm(key = "#projectId")
	public Map<String, Object> uploadTemplate(
			@RequestParam("projectId") String projectId,
			@RequestParam("file") MultipartFile file) {
		return pdfOverlayService.uploadTemplate(projectId, file);
	}

	@GetMapping("/answer/pdf-overlay/page/{pageIndex}")
	@PreAuthorize("hasAuthority('answer:list') or hasAuthority('project:update')")
	@EnableDataPerm(key = "#projectId")
	public ResponseEntity<Resource> previewAdminPage(
			@RequestParam("projectId") String projectId,
			@RequestParam(value = "fileId", required = false) String fileId,
			@PathVariable("pageIndex") int pageIndex) {
		byte[] png = pdfOverlayService.renderAdminPagePreview(projectId, fileId, pageIndex);
		return ResponseEntity.ok()
				.contentType(MediaType.IMAGE_PNG)
				.cacheControl(CacheControl.maxAge(Duration.ofMinutes(10)).cachePrivate())
				.body(new ByteArrayResource(png));
	}

	@PostMapping("/answer/pdf-overlay/preview")
	@PreAuthorize("hasAuthority('answer:list') or hasAuthority('project:update')")
	@EnableDataPerm(key = "#projectId")
	public ResponseEntity<Resource> previewSamplePdf(
			@RequestParam("projectId") String projectId,
			@RequestBody(required = false) ProjectSetting.PdfOverlayTemplate draftTemplate) {
		byte[] pdf = pdfOverlayService.renderSamplePreview(projectId, draftTemplate);
		return ResponseEntity.ok()
				.contentType(MediaType.APPLICATION_PDF)
				.header(HttpHeaders.CONTENT_DISPOSITION,
						ContentDisposition.inline().filename("preview.pdf", StandardCharsets.UTF_8).build().toString())
				.body(new ByteArrayResource(pdf));
	}

	@GetMapping("/answer/pdf-overlay/download")
	@PreAuthorize("hasAuthority('answer:export')")
	@EnableDataPerm(key = "#query.projectId")
	public ResponseEntity<Resource> downloadOverlay(
			DownloadQuery query,
			@RequestParam(value = "mode", defaultValue = "merged") String mode,
			@RequestParam(value = "exportToken", required = false) String exportToken,
			@RequestParam(value = "exportPassword", required = false) String exportPassword) {
		PdfOverlayServiceImpl.OverlayExportPayload payload = pdfOverlayService.exportOverlay(
				query, mode, exportToken, exportPassword);
		return ResponseEntity.ok()
				.contentType(MediaType.parseMediaType(payload.contentType()))
				.header(HttpHeaders.CONTENT_DISPOSITION,
						ContentDisposition.attachment().filename(payload.fileName(), StandardCharsets.UTF_8).build().toString())
				.body(new ByteArrayResource(payload.bytes()));
	}

	/** 公开问卷填写页顶部原件阅读预览（仅当问卷显式开启 showInSurveyHeader 时放行）。 */
	@GetMapping("/public/project/{projectId}/pdf-overlay/page/{pageIndex}")
	public ResponseEntity<Resource> previewPublicPage(
			@PathVariable("projectId") String projectId,
			@PathVariable("pageIndex") int pageIndex) {
		byte[] png = pdfOverlayService.renderPublicPagePreview(projectId, pageIndex);
		return ResponseEntity.ok()
				.contentType(MediaType.IMAGE_PNG)
				.cacheControl(CacheControl.maxAge(Duration.ofMinutes(15)).cachePublic())
				.body(new ByteArrayResource(png));
	}

}
