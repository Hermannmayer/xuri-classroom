package cn.surveyking.server.api;

import cn.surveyking.server.core.diag.DiagnosticsExporter;
import cn.surveyking.server.core.extension.spi.SystemCapabilityProvider;
import cn.surveyking.server.impl.AnonymousCleanupService;
import cn.surveyking.server.impl.FullSiteBackupService;
import cn.surveyking.server.service.ExportGuardService;
import lombok.RequiredArgsConstructor;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.core.io.Resource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.HashMap;
import java.util.Map;

/**
 * 整站备份与恢复、诊断日志导出与匿名答卷清理接口。
 */
@RestController
@RequestMapping("${api.prefix}/system")
@RequiredArgsConstructor
public class SystemBackupApi {

	private final FullSiteBackupService fullSiteBackupService;

	private final ExportGuardService exportGuardService;

	private final DiagnosticsExporter diagnosticsExporter;

	private final AnonymousCleanupService anonymousCleanupService;

	private final SystemCapabilityProvider capabilityProvider;

	@GetMapping("/backup")
	@PreAuthorize("hasRole('admin')")
	public void fullSiteBackup(jakarta.servlet.http.HttpServletResponse response) throws IOException {
		Path file = fullSiteBackupService.createBackup();
		try {
			String stamp = LocalDateTime.now().format(DateTimeFormatter.ofPattern("yyyyMMdd-HHmmss"));
			String rawPrefix = capabilityProvider.backupFilePrefix();
			String safePrefix = (rawPrefix != null && rawPrefix.matches("^[a-zA-Z0-9_-]{1,48}$"))
					? rawPrefix
					: "xuri-classroom";
			String fileName = safePrefix + "-backup-" + stamp + ".zip";
			response.setContentType("application/zip");
			response.setHeader("Content-Disposition", "attachment; filename=\"" + fileName + "\"");
			response.setContentLengthLong(Files.size(file));
			Files.copy(file, response.getOutputStream());
			response.flushBuffer();
			exportGuardService.record(ExportGuardService.EXPORT_BACKUP, "full-site", "整站备份",
					"下载整站备份 " + fileName);
		}
		finally {
			Files.deleteIfExists(file);
		}
	}

	@PostMapping(value = "/backup/restore", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
	@PreAuthorize("hasRole('admin')")
	public Map<String, Object> restoreBackup(@RequestParam("file") MultipartFile file) throws IOException {
		Map<String, Object> result = fullSiteBackupService.restoreBackup(file);
		exportGuardService.record(ExportGuardService.RESTORE_BACKUP, "full-site", "整站恢复",
				"上传备份并恢复整站");
		return result;
	}

	/** 手动清理过期的匿名答卷（支持显式传 days 参数，缺省按系统设置里的保留天数） */
	@PostMapping("/anonymous/cleanup")
	@PreAuthorize("hasRole('admin') or hasAuthority('system:setting:update')")
	public Map<String, Object> cleanupAnonymousAnswers(@RequestParam(required = false) Integer days,
			@RequestBody(required = false) Map<String, Object> body) {
		Integer effectiveDays = days;
		if (effectiveDays == null && body != null) {
			Object rawDays = body.get("days") != null ? body.get("days") : body.get("retentionDays");
			if (rawDays instanceof Number n) {
				effectiveDays = n.intValue();
			}
		}
		Map<String, Object> result = new HashMap<>();
		result.put("deleted", effectiveDays != null ? anonymousCleanupService.runNow(effectiveDays)
				: anonymousCleanupService.runNow());
		return result;
	}

	@GetMapping("/logs/export")
	@PreAuthorize("hasRole('admin') or hasAuthority('system:log:list')")
	public ResponseEntity<Resource> exportDiagnostics(@RequestParam(defaultValue = "7") int days) {
		byte[] zip = diagnosticsExporter.export(Math.min(Math.max(days, 1), 30));
		String fileName = "diagnostics-" + LocalDate.now().format(DateTimeFormatter.ofPattern("yyyyMMdd")) + ".zip";
		return ResponseEntity.ok()
				.header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"" + fileName + "\"")
				.contentType(MediaType.parseMediaType("application/zip")).contentLength(zip.length)
				.body(new ByteArrayResource(zip));
	}
}
