// PDF 批量导出任务的文件命名、目录解析、ZIP 格式标签、附件读取与任务/产物清理辅助工具。
package cn.surveyking.server.impl;

import cn.surveyking.server.core.constant.ErrorCode;
import cn.surveyking.server.core.exception.ErrorCodeException;
import cn.surveyking.server.domain.dto.DownloadQuery;
import cn.surveyking.server.domain.dto.FileQuery;
import cn.surveyking.server.domain.dto.ProjectView;
import cn.surveyking.server.domain.model.Answer;
import cn.surveyking.server.domain.model.Project;
import cn.surveyking.server.service.FileService;
import cn.surveyking.server.storage.StorageProperties;
import lombok.extern.slf4j.Slf4j;
import org.springframework.core.io.Resource;
import org.springframework.http.ResponseEntity;
import org.springframework.util.StringUtils;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.file.DirectoryStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.function.Consumer;

@Slf4j
final class AnswerPdfJobStorageHelper {

	private static final String EXPORT_DIR = "answer-pdf-exports";

	private AnswerPdfJobStorageHelper() {
	}

	static String displayName(Answer answer) {
		if (StringUtils.hasText(answer.getAnswererName())) {
			return answer.getAnswererName().trim();
		}
		if (Boolean.TRUE.equals(answer.getIsAnonymous())) {
			return "匿名";
		}
		return StringUtils.hasText(answer.getCreateBy()) ? "账号" + answer.getCreateBy() : "答卷";
	}

	static String entryBaseName(Answer answer) {
		StringBuilder name = new StringBuilder(displayName(answer));
		Integer attemptNo = answer.getAttemptNo();
		if (attemptNo != null && attemptNo.intValue() > 0) {
			name.append("_第").append(attemptNo.intValue() + 1).append("次");
		}
		return name.toString();
	}

	static String rosterBaseName(ProjectView project, String className) {
		String scope = StringUtils.hasText(className) ? className
				: (project != null && StringUtils.hasText(project.getName()) ? project.getName() : "答卷");
		return "成绩确认单-" + scope + "-" + new SimpleDateFormat("yyyyMMddHHmm").format(new Date());
	}

	static String uniqueEntryName(Set<String> usedNames, String dir, DownloadQuery.DownloadType output,
			String baseName) {
		String ext = outputExt(output);
		String safe = sanitizeEntryName(baseName);
		String prefix = StringUtils.hasText(dir) ? dir + "/" : "";
		String candidate = prefix + safe + "." + ext;
		int index = 2;
		while (!usedNames.add(candidate)) {
			candidate = prefix + safe + "(" + index + ")." + ext;
			index = index + 1;
		}
		return candidate;
	}

	static String outputDir(DownloadQuery.DownloadType output) {
		switch (output) {
			case answerSheetPdf:
				return "答题卷";
			case answerImage:
				return "长图";
			case confirmSheetPdf:
				return "确认单";
			case answerPdf:
			default:
				return "成绩单";
		}
	}

	static String outputExt(DownloadQuery.DownloadType output) {
		return output == DownloadQuery.DownloadType.answerImage ? "png" : "pdf";
	}

	static String sanitizeEntryName(String name) {
		String text = StringUtils.hasText(name) ? name.replace('\\', '_').replace('/', '_') : "答卷";
		StringBuilder safe = new StringBuilder();
		for (int i = 0; i < text.length(); i++) {
			char ch = text.charAt(i);
			if (ch < 0x20 || ch == 0x7f || ch == ':' || ch == '*' || ch == '?' || ch == '"' || ch == '<' || ch == '>'
					|| ch == '|') {
				safe.append('_');
			}
			else {
				safe.append(ch);
			}
		}
		String result = safe.toString().replace("..", "_").trim();
		if (!StringUtils.hasText(result)) result = "答卷";
		return result.length() > 120 ? result.substring(0, 120) : result;
	}

	static String zipFileName(Project project, String className, List<DownloadQuery.DownloadType> outputs) {
		StringBuilder name = new StringBuilder();
		name.append(StringUtils.hasText(project.getName()) ? project.getName() : "答卷");
		if (StringUtils.hasText(className)) name.append("-").append(className);
		name.append("-").append(zipFormatTag(outputs)).append("-")
				.append(new SimpleDateFormat("yyyyMMddHHmm").format(new Date())).append(".zip");
		return name.toString();
	}

	static String zipFormatTag(List<DownloadQuery.DownloadType> outputs) {
		if (outputs == null || outputs.isEmpty()) return "答卷PDF";
		if (outputs.size() == 1) {
			DownloadQuery.DownloadType only = outputs.get(0);
			return only == DownloadQuery.DownloadType.answerPdf ? "答卷PDF" : outputDir(only);
		}
		List<String> tags = new ArrayList<>();
		for (DownloadQuery.DownloadType output : outputs) tags.add(outputDir(output));
		return String.join("+", tags);
	}

	static Path exportDirectory(StorageProperties storageProperties) {
		StorageProperties.LocalStorage local = storageProperties.getLocal();
		String root = local == null ? null : local.getRootPath();
		Path base = StringUtils.hasText(root) ? Paths.get(root)
				: Paths.get(System.getProperty("java.io.tmpdir"), "surveyking");
		return base.toAbsolutePath().normalize().resolve(EXPORT_DIR);
	}

	static void deleteQuietly(Path path) {
		if (path == null) return;
		try {
			Files.deleteIfExists(path);
		}
		catch (IOException e) {
			log.warn("删除 PDF 导出产物失败: {}, {}", path, e.getMessage());
		}
	}

	static byte[] loadFileBytes(FileService fileService, String fileId) {
		if (!StringUtils.hasText(fileId)) {
			return null;
		}
		try {
			ResponseEntity<Resource> response = fileService.loadFile(new FileQuery(fileId));
			Resource resource = response == null ? null : response.getBody();
			if (resource == null) {
				return null;
			}
			try (InputStream in = resource.getInputStream();
					ByteArrayOutputStream out = new ByteArrayOutputStream(64 * 1024)) {
				byte[] buffer = new byte[8192];
				int read;
				while ((read = in.read(buffer)) > 0) {
					out.write(buffer, 0, read);
				}
				return out.toByteArray();
			}
		}
		catch (Exception e) {
			log.warn("读取答卷附件失败（跳过该图片）: fileId={}, {}", fileId, e.getMessage());
			return null;
		}
	}

	static void cleanupExpiredFiles(Path dir, long deadline) {
		if (!Files.isDirectory(dir)) return;
		try (DirectoryStream<Path> stream = Files.newDirectoryStream(dir)) {
			for (Path path : stream) {
				try {
					if (Files.getLastModifiedTime(path).toMillis() < deadline) {
						Files.deleteIfExists(path);
					}
				}
				catch (IOException e) {
					log.warn("清理 PDF 导出产物失败: {}, {}", path, e.getMessage());
				}
			}
		}
		catch (IOException e) {
			log.warn("扫描 PDF 导出目录失败: {}", e.getMessage());
		}
	}

	static void pruneExpired(Map<String, AnswerPdfJobServiceImpl.ExportJob> jobs, long ttlMillis,
			Consumer<String> deleteArtifact) {
		long deadline = System.currentTimeMillis() - ttlMillis;
		for (AnswerPdfJobServiceImpl.ExportJob job : new ArrayList<>(jobs.values())) {
			if (job.getFinishedAt() > 0L && job.getFinishedAt() < deadline) {
				deleteArtifact.accept(job.getId());
				jobs.remove(job.getId());
			}
		}
	}

	static void pruneAndEnforceJobLimit(Map<String, AnswerPdfJobServiceImpl.ExportJob> jobs, String operatorId,
			long ttlMillis, int maxJobsPerUser, int maxTotalJobs, Consumer<String> deleteArtifact) {
		pruneExpired(jobs, ttlMillis, deleteArtifact);
		List<AnswerPdfJobServiceImpl.ExportJob> userJobs = new ArrayList<>();
		for (AnswerPdfJobServiceImpl.ExportJob existing : jobs.values()) {
			if (Objects.equals(operatorId, existing.getOperatorId())) {
				userJobs.add(existing);
			}
		}
		if (userJobs.size() >= maxJobsPerUser) {
			evictFinished(jobs, userJobs, userJobs.size() - maxJobsPerUser + 1, deleteArtifact);
			long remain = jobs.values().stream().filter(j -> Objects.equals(operatorId, j.getOperatorId())).count();
			if (remain >= maxJobsPerUser) {
				throw new ErrorCodeException(ErrorCode.ValidationError, "当前 PDF 导出任务过多，请稍后再试");
			}
		}
		if (jobs.size() >= maxTotalJobs) {
			evictFinished(jobs, new ArrayList<>(jobs.values()), jobs.size() - maxTotalJobs + 1, deleteArtifact);
			if (jobs.size() >= maxTotalJobs) {
				throw new ErrorCodeException(ErrorCode.ValidationError, "当前 PDF 导出任务过多，请稍后再试");
			}
		}
	}

	private static void evictFinished(Map<String, AnswerPdfJobServiceImpl.ExportJob> jobs,
			List<AnswerPdfJobServiceImpl.ExportJob> pool, int toEvict, Consumer<String> deleteArtifact) {
		List<AnswerPdfJobServiceImpl.ExportJob> finished = new ArrayList<>();
		for (AnswerPdfJobServiceImpl.ExportJob existing : pool) {
			if (existing.getFinishedAt() > 0L) {
				finished.add(existing);
			}
		}
		finished.sort((a, b) -> Long.compare(a.getFinishedAt(), b.getFinishedAt()));
		int evicted = 0;
		for (AnswerPdfJobServiceImpl.ExportJob job : finished) {
			if (evicted >= toEvict) {
				break;
			}
			deleteArtifact.accept(job.getId());
			jobs.remove(job.getId());
			evicted++;
		}
	}

}
