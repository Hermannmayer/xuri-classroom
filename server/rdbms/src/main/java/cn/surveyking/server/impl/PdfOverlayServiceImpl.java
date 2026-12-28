// PDF 底图套打服务：负责模板上传校验、预览页渲染、试打预览与批量合并/拆分导出。
package cn.surveyking.server.impl;

import cn.surveyking.server.core.common.PaginationResponse;
import cn.surveyking.server.core.constant.AppConsts;
import cn.surveyking.server.core.constant.ErrorCode;
import cn.surveyking.server.core.exception.ErrorCodeException;
import cn.surveyking.server.core.export.AnswerPdfOverlayExporter;
import cn.surveyking.server.domain.dto.AnswerQuery;
import cn.surveyking.server.domain.dto.AnswerView;
import cn.surveyking.server.domain.dto.DownloadQuery;
import cn.surveyking.server.domain.dto.FileView;
import cn.surveyking.server.domain.dto.ProjectSetting;
import cn.surveyking.server.domain.dto.ProjectView;
import cn.surveyking.server.domain.dto.UploadFileRequest;
import cn.surveyking.server.service.AnswerService;
import cn.surveyking.server.service.ExportGuardService;
import cn.surveyking.server.service.FileService;
import cn.surveyking.server.service.ProjectService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;
import org.springframework.web.multipart.MultipartFile;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

@Service
@RequiredArgsConstructor
public class PdfOverlayServiceImpl {

	private static final long MAX_PDF_BYTES = 10L * 1024 * 1024;

	private static final int MAX_BATCH_ANSWERS = 300;

	private final ProjectService projectService;

	private final AnswerService answerService;

	private final FileService fileService;

	private final ExportGuardService exportGuardService;

	public Map<String, Object> uploadTemplate(String projectId, MultipartFile file) {
		if (!StringUtils.hasText(projectId)) {
			throw new ErrorCodeException(ErrorCode.ValidationError, "缺少项目编号");
		}
		if (file == null || file.isEmpty()) {
			throw new ErrorCodeException(ErrorCode.ValidationError, "请选择要上传的 PDF 文件");
		}
		String originalName = file.getOriginalFilename() == null ? "template.pdf" : file.getOriginalFilename().trim();
		if (!originalName.toLowerCase(Locale.ROOT).endsWith(".pdf")) {
			throw new ErrorCodeException(ErrorCode.ValidationError, "仅支持上传 .pdf 格式文件（请在 Word/WPS 中另存为 PDF）");
		}
		if (file.getSize() > MAX_PDF_BYTES) {
			throw new ErrorCodeException(ErrorCode.ValidationError, "PDF 底图大小不能超过 10MB");
		}
		byte[] bytes;
		try {
			bytes = file.getBytes();
		}
		catch (IOException ex) {
			throw new ErrorCodeException(ErrorCode.ValidationError, "读取上传文件失败");
		}
		AnswerPdfOverlayExporter.TemplateInspectResult inspect;
		try {
			inspect = AnswerPdfOverlayExporter.inspectTemplate(bytes);
		}
		catch (IllegalArgumentException | IOException ex) {
			throw new ErrorCodeException(ErrorCode.ValidationError, ex.getMessage());
		}

		UploadFileRequest uploadReq = new UploadFileRequest();
		uploadReq.setFile(file);
		uploadReq.setFileType(AppConsts.FileType.ANSWER_ATTACHMENT);
		uploadReq.setProjectId(projectId);
		uploadReq.setOwnerType("project");
		uploadReq.setOwnerId(projectId);
		uploadReq.setPublicRead(Boolean.TRUE);
		FileView saved = fileService.upload(uploadReq);

		Map<String, Object> result = new LinkedHashMap<>();
		result.put("fileId", saved.getId());
		result.put("fileName", originalName);
		result.put("pageCount", inspect.pageCount());
		result.put("widths", inspect.widths());
		result.put("heights", inspect.heights());
		return result;
	}

	public byte[] renderAdminPagePreview(String projectId, String fileId, int pageIndex) {
		String targetFileId = fileId;
		if (!StringUtils.hasText(targetFileId)) {
			ProjectView project = requireProject(projectId);
			ProjectSetting.PdfOverlayTemplate tpl = project.getSetting() == null ? null
					: project.getSetting().getPdfOverlayTemplate();
			targetFileId = tpl == null ? null : tpl.getFileId();
		}
		if (!StringUtils.hasText(targetFileId)) {
			throw new ErrorCodeException(ErrorCode.ValidationError, "尚未上传 PDF 底图");
		}
		byte[] pdfBytes = AnswerPdfJobStorageHelper.loadFileBytes(fileService, targetFileId);
		if (pdfBytes == null || pdfBytes.length == 0) {
			throw new ErrorCodeException(ErrorCode.FileNotExists, "PDF 底图文件不存在或已被删除");
		}
		try {
			return AnswerPdfOverlayExporter.renderPagePreviewPng(pdfBytes, pageIndex);
		}
		catch (IllegalArgumentException | IOException ex) {
			throw new ErrorCodeException(ErrorCode.ValidationError, ex.getMessage());
		}
	}

	public byte[] renderPublicPagePreview(String projectId, int pageIndex) {
		ProjectView project = requireProject(projectId);
		ProjectSetting.PdfOverlayTemplate tpl = project.getSetting() == null ? null
				: project.getSetting().getPdfOverlayTemplate();
		if (tpl == null || !StringUtils.hasText(tpl.getFileId()) || !Boolean.TRUE.equals(tpl.getShowInSurveyHeader())) {
			throw new ErrorCodeException(ErrorCode.FileNotExists, "当前问卷未开启公开文档预览");
		}
		byte[] pdfBytes = AnswerPdfJobStorageHelper.loadFileBytes(fileService, tpl.getFileId());
		if (pdfBytes == null || pdfBytes.length == 0) {
			throw new ErrorCodeException(ErrorCode.FileNotExists, "PDF 文档不存在");
		}
		try {
			return AnswerPdfOverlayExporter.renderPagePreviewPng(pdfBytes, pageIndex);
		}
		catch (IllegalArgumentException | IOException ex) {
			throw new ErrorCodeException(ErrorCode.ValidationError, ex.getMessage());
		}
	}

	public byte[] renderSamplePreview(String projectId, ProjectSetting.PdfOverlayTemplate draftTemplate) {
		ProjectView project = requireProject(projectId);
		ProjectSetting.PdfOverlayTemplate tpl = draftTemplate != null && StringUtils.hasText(draftTemplate.getFileId())
				? draftTemplate
				: (project.getSetting() == null ? null : project.getSetting().getPdfOverlayTemplate());
		if (tpl == null || !StringUtils.hasText(tpl.getFileId())) {
			throw new ErrorCodeException(ErrorCode.ValidationError, "请先上传 PDF 底图");
		}
		byte[] pdfBytes = AnswerPdfJobStorageHelper.loadFileBytes(fileService, tpl.getFileId());
		if (pdfBytes == null || pdfBytes.length == 0) {
			throw new ErrorCodeException(ErrorCode.FileNotExists, "PDF 底图文件不存在");
		}
		AnswerQuery query = new AnswerQuery();
		query.setProjectId(projectId);
		query.setCurrent(1);
		query.setPageSize(1);
		PaginationResponse<AnswerView> page = answerService.listAnswer(query);
		AnswerView firstReal = (page != null && page.getList() != null && !page.getList().isEmpty())
				? page.getList().get(0)
				: null;
		try {
			return AnswerPdfOverlayExporter.renderSamplePreviewPdf(
					pdfBytes, tpl, project, firstReal, fid -> AnswerPdfJobStorageHelper.loadFileBytes(fileService, fid));
		}
		catch (IllegalArgumentException | IOException ex) {
			throw new ErrorCodeException(ErrorCode.ValidationError, ex.getMessage());
		}
	}

	public record OverlayExportPayload(byte[] bytes, String fileName, String contentType) {
	}

	public OverlayExportPayload exportOverlay(
			DownloadQuery query, String mode, String exportToken, String exportPassword) {
		if (StringUtils.hasText(exportToken)) {
			exportGuardService.assertTokenAllowed(exportToken);
		}
		else {
			exportGuardService.assertExportAllowed(exportPassword);
		}
		ProjectView project = requireProject(query.getProjectId());
		ProjectSetting.PdfOverlayTemplate tpl = project.getSetting() == null ? null
				: project.getSetting().getPdfOverlayTemplate();
		if (tpl == null || !StringUtils.hasText(tpl.getFileId())) {
			throw new ErrorCodeException(ErrorCode.ValidationError, "当前问卷尚未配置 PDF 套打底图");
		}
		byte[] pdfBytes = AnswerPdfJobStorageHelper.loadFileBytes(fileService, tpl.getFileId());
		if (pdfBytes == null || pdfBytes.length == 0) {
			throw new ErrorCodeException(ErrorCode.FileNotExists, "PDF 底图文件不存在或已被删除");
		}

		AnswerQuery answerQuery = new AnswerQuery();
		answerQuery.setProjectId(query.getProjectId());
		answerQuery.setIds(query.getIds());
		answerQuery.setClassId(query.getClassId());
		answerQuery.setSessionId(query.getSessionId());
		answerQuery.setStartTime(query.getStartTime());
		answerQuery.setEndTime(query.getEndTime());
		answerQuery.setGradeStatus(query.getGradeStatus());
		answerQuery.setCreateByName(query.getCreateByName());
		answerQuery.setMinScore(query.getMinScore());
		answerQuery.setMaxScore(query.getMaxScore());
		answerQuery.setIncludeAnonymous(query.getIncludeAnonymous());
		answerQuery.setCurrent(1);
		answerQuery.setPageSize(MAX_BATCH_ANSWERS + 1);

		PaginationResponse<AnswerView> page = answerService.listAnswer(answerQuery);
		List<AnswerView> answers = page == null || page.getList() == null ? List.of() : page.getList();
		if (answers.isEmpty()) {
			throw new ErrorCodeException(ErrorCode.ValidationError, "当前筛选范围内没有可导出的答卷");
		}
		if (answers.size() > MAX_BATCH_ANSWERS) {
			throw new ErrorCodeException(ErrorCode.ValidationError,
					"单次套打最多支持 " + MAX_BATCH_ANSWERS + " 份，请按时间或班级筛选后分批导出");
		}

		String projectTitle = StringUtils.hasText(project.getName()) ? project.getName().trim() : "套打文档";
		String safeTitle = projectTitle.replaceAll("[\\\\/:*?\"<>|\\r\\n]+", "_");
		try {
			if ("zip".equalsIgnoreCase(mode)) {
				ByteArrayOutputStream zipOut = new ByteArrayOutputStream(256 * 1024);
				AnswerPdfOverlayExporter.exportZip(
						pdfBytes, tpl, project, answers,
						fid -> AnswerPdfJobStorageHelper.loadFileBytes(fileService, fid),
						zipOut);
				exportGuardService.record(ExportGuardService.EXPORT_ANSWER, query.getProjectId(), project.getName(),
						"PDF 套打拆分导出（共 " + answers.size() + " 份）", ExportGuardService.answerExportScope(query));
				return new OverlayExportPayload(zipOut.toByteArray(), safeTitle + "-套打拆分.zip", "application/zip");
			}
			byte[] merged = AnswerPdfOverlayExporter.exportMergedPdf(
					pdfBytes, tpl, project, answers,
					fid -> AnswerPdfJobStorageHelper.loadFileBytes(fileService, fid));
			exportGuardService.record(ExportGuardService.EXPORT_ANSWER, query.getProjectId(), project.getName(),
					"PDF 套打合并打印（共 " + answers.size() + " 份）", ExportGuardService.answerExportScope(query));
			return new OverlayExportPayload(merged, safeTitle + "-套打打印.pdf", "application/pdf");
		}
		catch (IllegalArgumentException | IOException ex) {
			throw new ErrorCodeException(ErrorCode.ValidationError, "PDF 套打导出失败：" + ex.getMessage());
		}
	}

	private ProjectView requireProject(String projectId) {
		if (!StringUtils.hasText(projectId)) {
			throw new ErrorCodeException(ErrorCode.ValidationError, "缺少项目编号");
		}
		ProjectView project = projectService.getProject(projectId);
		if (project == null) {
			throw new ErrorCodeException(ErrorCode.ProjectNotFound, "问卷项目不存在");
		}
		return project;
	}

}
