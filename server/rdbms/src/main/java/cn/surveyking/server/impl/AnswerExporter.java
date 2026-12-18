package cn.surveyking.server.impl;

import cn.surveyking.server.core.constant.AttachmentNameVariableEnum;
import cn.surveyking.server.core.constant.ErrorCode;
import cn.surveyking.server.core.constant.ProjectModeEnum;
import cn.surveyking.server.core.exception.ErrorCodeException;
import cn.surveyking.server.core.exception.InternalServerError;
import cn.surveyking.server.core.export.ScoreWorkbookWriter;
import cn.surveyking.server.core.extension.spi.ExportDataMasker;
import cn.surveyking.server.core.extension.spi.ExportDecoratorSpi;
import cn.surveyking.server.core.uitls.ExcelExporter;
import cn.surveyking.server.core.uitls.SchemaHelper;
import cn.surveyking.server.core.uitls.SecurityContextUtils;
import cn.surveyking.server.domain.dto.AnswerExportCriteria;
import cn.surveyking.server.domain.dto.AnswerView;
import cn.surveyking.server.domain.dto.DownloadData;
import cn.surveyking.server.domain.dto.DownloadQuery;
import cn.surveyking.server.domain.dto.FileQuery;
import cn.surveyking.server.domain.dto.FileView;
import cn.surveyking.server.domain.dto.ProjectView;
import cn.surveyking.server.domain.dto.SurveySchema;
import cn.surveyking.server.domain.model.Project;
import cn.surveyking.server.service.FileService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.BeanUtils;
import org.springframework.context.i18n.LocaleContextHolder;
import org.springframework.core.io.InputStreamResource;
import org.springframework.core.io.Resource;
import org.springframework.http.MediaType;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;

import java.io.BufferedOutputStream;
import java.io.ByteArrayOutputStream;
import java.io.FilterInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.PipedInputStream;
import java.io.PipedOutputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.text.SimpleDateFormat;
import java.util.Collection;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

@Component
@RequiredArgsConstructor
@Slf4j
public class AnswerExporter {

	private final FileService fileService;

	private final ExportDecoratorSpi exportDecoratorSpi;

	private final ExportDataMasker exportDataMasker;

	/** 默认按传统 Excel 明细导出，委托给支持多格式的重载方法。 */
	public DownloadData downloadSurvey(Project project, List<AnswerView> answerViews) {
		return downloadSurvey(project, answerViews, null);
	}

	/** 先落临时文件校验完整再流式返回，支持 legacy / workbook / csv 三种格式。 */
	public DownloadData downloadSurvey(Project project, List<AnswerView> answerViews, DownloadQuery query) {
		long startMs = System.currentTimeMillis();
		String format = query == null || !StringUtils.hasText(query.getFormat()) ? "legacy"
				: query.getFormat().trim().toLowerCase(Locale.ROOT);
		DownloadData download = new DownloadData();
		Path tempFile = null;
		try {
			String suffix = "csv".equals(format) ? ".csv" : ".xlsx";
			tempFile = Files.createTempFile("xuri-export-", suffix);
			try (OutputStream fileOut = new BufferedOutputStream(Files.newOutputStream(tempFile))) {
				if ("workbook".equals(format)) {
					ProjectView view = toProjectView(project);
					ScoreWorkbookWriter.writeWorkbook(fileOut, view, toCriteria(query), answerViews,
							exportDecoratorSpi, exportDataMasker, SecurityContextUtils.getUserId());
					download.setFileName(project.getName() + "-成绩册.xlsx");
					download.setMediaType(MediaType
						.parseMediaType("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"));
				}
				else if ("csv".equals(format)) {
					ProjectView view = toProjectView(project);
					ScoreWorkbookWriter.writeCsv(fileOut, view, toCriteria(query), answerViews);
					download.setFileName(project.getName() + ".csv");
					download.setMediaType(MediaType.parseMediaType("text/csv;charset=UTF-8"));
				}
				else {
					export(project, answerViews, fileOut);
					download.setFileName(project.getName() + ".xlsx");
					download.setMediaType(MediaType
						.parseMediaType("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"));
				}
			}
			long size = Files.size(tempFile);
			Path fileToDelete = tempFile;
			InputStream deleteOnClose = new FilterInputStream(Files.newInputStream(fileToDelete)) {
				@Override
				public void close() throws IOException {
					try {
						super.close();
					}
					finally {
						Files.deleteIfExists(fileToDelete);
					}
				}
			};
			download.setResource(new InputStreamResource(deleteOnClose));
			log.info("导出答卷完成: projectId={}, format={}, rows={}, bytes={}, costMs={}",
					project == null ? "" : project.getId(), format, answerViews == null ? 0 : answerViews.size(), size,
					System.currentTimeMillis() - startMs);
			tempFile = null;
			return download;
		}
		catch (Exception e) {
			if (tempFile != null) {
				try {
					Files.deleteIfExists(tempFile);
				}
				catch (IOException ignored) {
				}
			}
			log.error("导出答卷失败 projectId={} format={}", project == null ? "" : project.getId(), format, e);
			throw new InternalServerError("导出答卷失败：" + e.getMessage());
		}
	}

	private static ProjectView toProjectView(Project project) {
		ProjectView view = new ProjectView();
		if (project != null) {
			BeanUtils.copyProperties(project, view);
		}
		return view;
	}

	private static AnswerExportCriteria toCriteria(DownloadQuery query) {
		AnswerExportCriteria criteria = new AnswerExportCriteria();
		if (query == null) {
			return criteria;
		}
		criteria.setProjectId(query.getProjectId());
		criteria.setClassId(query.getClassId());
		criteria.setSessionId(query.getSessionId());
		if (StringUtils.hasText(query.getDedupMode())) {
			try {
				criteria.setDedupMode(AnswerExportCriteria.DedupMode.valueOf(query.getDedupMode().trim().toUpperCase(Locale.ROOT)));
			}
			catch (IllegalArgumentException ignored) {
			}
		}
		if (StringUtils.hasText(query.getDetailMode())) {
			try {
				criteria.setDetailMode(
						AnswerExportCriteria.DetailMode.valueOf(query.getDetailMode().trim().toUpperCase(Locale.ROOT)));
			}
			catch (IllegalArgumentException ignored) {
			}
		}
		return criteria;
	}

	public DownloadData downloadAttachmentZip(Project project, List<AnswerView> answers, DownloadQuery query) {
		DownloadData downloadData = new DownloadData();

		downloadData.setResource(new InputStreamResource(answerAttachToZip(project, answers, query)));
		downloadData.setFileName(project.getName() + ".zip");
		downloadData.setMediaType(MediaType.parseMediaType("application/zip"));
		return downloadData;
	}

	public DownloadData generateSurveyAttachment(Project project, AnswerView answer) {
		DownloadData downloadData = new DownloadData();
		List<FileView> files = answer.getAttachment();

		if (files.size() == 1) {
			FileView attachment = files.get(0);
			downloadData.setFileName(attachment.getOriginalName());
			downloadData.setResource(fileService.loadFile(new FileQuery(attachment.getId())).getBody());
		}
		else {

			downloadData.setResource(new InputStreamResource(
					answerAttachToZip(project, Collections.singletonList(answer), new DownloadQuery())));
			downloadData.setFileName(answer.getId() + ".zip");
			downloadData.setMediaType(MediaType.parseMediaType("application/zip"));
		}
		return downloadData;
	}

	private static final ExecutorService ZIP_EXPORT_POOL = new ThreadPoolExecutor(2, 2, 60L, TimeUnit.SECONDS,
			new ArrayBlockingQueue<>(4), r -> {
				Thread t = new Thread(r, "answer-zip-export");
				t.setDaemon(true);
				return t;
			});

	/** 将单个问卷的附件转成 zip 压缩包 */
	private InputStream answerAttachToZip(Project project, List<AnswerView> answers, DownloadQuery query) {
		try {
			PipedOutputStream outputStream = new PipedOutputStream();
			PipedInputStream inputStream = new PipedInputStream(outputStream, 65536);
			Locale locale = LocaleContextHolder.getLocale();
			try {
				ZIP_EXPORT_POOL.execute(() -> {
					Locale previousLocale = LocaleContextHolder.getLocale();
					try (ZipOutputStream zout = new ZipOutputStream(outputStream);) {
						LocaleContextHolder.setLocale(locale);
						int[] serialNum = { 0, 0 };
						java.util.Set<String> usedNames = new java.util.HashSet<>();
						List<SurveySchema> uploadQuestions = SchemaHelper.flatSurveySchema(project.getSurvey())
							.stream()
							.filter(qSchema -> SurveySchema.QuestionType.Upload.equals(qSchema.getType())
									|| SurveySchema.QuestionType.Signature.equals(qSchema.getType())
									|| SurveySchema.QuestionType.File.equals(qSchema.getType()))
							.collect(Collectors.toList());
						answers.forEach(answer -> {
							serialNum[1] = 0;
							if (answer.getAttachment() == null) {
								return;
							}
							answer.getAttachment().forEach(attachment -> {
								serialNum[0] += 1;
								serialNum[1] += 1;
								try {
									Resource resource = fileService.loadFile(new FileQuery(attachment.getId())).getBody();
									if (resource == null) {
										log.warn("导出答卷附件不存在，已跳过 attachmentId={}", attachment.getId());
										return;
									}
									String parsedFileName = parseAttachmentNameByExp(answer, query.getNameExp(), attachment,
											serialNum, uploadQuestions);
									String baseName = sanitizeZipEntryName(parsedFileName, "attachment-" + serialNum[0]);
									String entryName = uniqueZipEntryName(baseName, usedNames);
									ZipEntry entry = new ZipEntry(entryName);
									try (InputStream resourceInputStream = resource.getInputStream()) {
										zout.putNextEntry(entry);
										byte[] buffer = new byte[8192];
										int read;
										while ((read = resourceInputStream.read(buffer)) != -1) {
											zout.write(buffer, 0, read);
										}
										zout.closeEntry();
									}
								}
								catch (ErrorCodeException | IOException e) {
									log.warn("导出答卷附件失败，已跳过 attachmentId={}", attachment.getId(), e);
								}

							});
						});

						if (DownloadQuery.DownloadType.answerAttachment.equals(query.getType())) {
							ByteArrayOutputStream byteArrayOutputStream = new ByteArrayOutputStream();
							export(project, answers, byteArrayOutputStream);
							ZipEntry entry = new ZipEntry(
									sanitizeZipEntryName(project.getName() + ".xlsx", "answers.xlsx"));
							zout.putNextEntry(entry);
							zout.write(byteArrayOutputStream.toByteArray());
						}
					}
					catch (Exception e) {
						log.warn("生成答卷附件压缩包失败 projectId={}", project.getId(), e);
					}
					finally {
						LocaleContextHolder.setLocale(previousLocale);
						SecurityContextHolder.clearContext();
					}
				});
			}
			catch (RejectedExecutionException rejected) {
				try {
					outputStream.close();
				}
				catch (IOException ignored) {
				}
				throw new ErrorCodeException(ErrorCode.SERVICE_BUSY, "当前附件打包任务过多，请稍后再试");
			}
			return inputStream;
		}
		catch (ErrorCodeException | InternalServerError e) {
			throw e;
		}
		catch (Exception e) {
			throw new InternalServerError("生成压缩文件失败", e);
		}
	}

	private String uniqueZipEntryName(String baseName, java.util.Set<String> usedNames) {
		if (usedNames.add(baseName)) {
			return baseName;
		}
		int dot = baseName.lastIndexOf('.');
		String prefix = dot > 0 ? baseName.substring(0, dot) : baseName;
		String suffix = dot > 0 ? baseName.substring(dot) : "";
		int index = 2;
		while (true) {
			String candidate = prefix + "(" + index + ")" + suffix;
			if (usedNames.add(candidate)) {
				return candidate;
			}
			index++;
		}
	}

	private void export(Project project, List<AnswerView> answerViews, OutputStream outputStream) {
		List<SurveySchema> schemaDataTypes = SchemaHelper.flatSurveySchema(project.getSurvey());

		ProjectModeEnum exportMode = project.getMode();
		if (ProjectModeEnum.survey.equals(exportMode) && project.getSetting() != null
				&& project.getSetting().getExamSetting() != null
				&& Boolean.TRUE.equals(project.getSetting().getExamSetting().getScoringEnabled())) {
			exportMode = ProjectModeEnum.exam;
		}
		final ProjectModeEnum scoringMode = exportMode;
		int[] indexArr = { 0 };
		List<AnswerView> safeViews = answerViews == null ? Collections.emptyList() : answerViews;
		new ExcelExporter.Builder().setSheetName(project.getName())
			.setOutputStream(outputStream)
			.setRows(safeViews.stream().map(answer -> {
				int rowIndex = ++indexArr[0];
				return SchemaHelper.parseRowData(answer, schemaDataTypes, rowIndex, scoringMode);
			}).collect(Collectors.toList()))
			.setColumns(SchemaHelper.parseColumns(schemaDataTypes, scoringMode))
			.build()
			.exportToStream();
	}

	/** 返回 新的附件名称；返回 新的附件名称 */
	private String parseAttachmentNameByExp(AnswerView answerView, String nameExp, FileView file, int[] serialNum,
			List<SurveySchema> uploadQuestions) {
		if (StringUtils.hasText(nameExp)) {
			String fileName = nameExp;
			LinkedHashMap<String, Object> answerMap = answerView.getAnswer();
			Pattern pattern = Pattern.compile("#\\{([a-zA-Z0-9]+)\\.?([a-zA-Z0-9]*)\\}");
			Matcher matcher = pattern.matcher(nameExp);
			String exp, questionId, optionId = null;
			while (matcher.find()) {
				int count = matcher.groupCount();
				exp = matcher.group(0);
				questionId = matcher.group(1);
				if (count > 1) {
					optionId = matcher.group(2);
				}
				String expValue = "";
				if (AttachmentNameVariableEnum.projectId.name().equals(questionId)) {
					expValue = answerView.getProjectId();
				}
				else if (AttachmentNameVariableEnum.serialNum.name().equals(questionId)) {
					expValue = serialNum[0] + "";
				}
				else if (AttachmentNameVariableEnum.serialNumInAnswer.name().equals(questionId)) {
					expValue = serialNum[1] + "";
				}
				else if (AttachmentNameVariableEnum.uploadDate.name().equals(questionId)) {
					if (answerView.getCreateAt() != null) {
						SimpleDateFormat sdf = new SimpleDateFormat("yyyyMMdd");
						expValue = sdf.format(answerView.getCreateAt());
					}
				}
				else if (AttachmentNameVariableEnum.uploadDateTime.name().equals(questionId)) {
					if (answerView.getCreateAt() != null) {
						SimpleDateFormat sdf = new SimpleDateFormat("yyyyMMddHHmmss");
						expValue = sdf.format(answerView.getCreateAt());
					}
				}
				else if (AttachmentNameVariableEnum.sourceName.name().equals(questionId)) {
					String withoutSuffix = getFileNameWithoutSuffix(file.getOriginalName());
					expValue = withoutSuffix != null ? withoutSuffix : (file.getOriginalName() == null ? "" : file.getOriginalName());
				}
				else if (AttachmentNameVariableEnum.questionTitle.name().equals(questionId)) {
					if (answerMap != null && uploadQuestions != null) {
						for (SurveySchema uploadQuestion : uploadQuestions) {
							if (uploadQuestion == null || uploadQuestion.getId() == null) {
								continue;
							}
							Object qValue = answerMap.get(uploadQuestion.getId());
							if (containsAttachmentId(qValue, file.getId())) {
								expValue = uploadQuestion.getTitle() == null ? "" : uploadQuestion.getTitle();
								break;
							}
						}
					}
				}
				else if (answerMap != null) {
					Object rawQuestionValue = answerMap.get(questionId);
					if (rawQuestionValue instanceof Map<?, ?>) {
						Map<?, ?> questionValue = (Map<?, ?>) rawQuestionValue;
						Object val = null;
						if (StringUtils.hasText(optionId)) {
							val = questionValue.get(optionId);
						}
						else if (!questionValue.isEmpty()) {
							val = questionValue.values().iterator().next();
						}
						expValue = val == null ? "" : val.toString();
					}
					else if (rawQuestionValue != null) {
						expValue = rawQuestionValue.toString();
					}
				}

				fileName = StringUtils.replace(fileName, exp, expValue == null ? "" : expValue);
			}
			String suffix = getFileExtension(file.getOriginalName());

			if (suffix != null) {
				return fileName + "." + suffix;
			}
			return fileName;
		}
		else {

			return file.getOriginalName();
		}
	}

	private boolean containsAttachmentId(Object value, String fileId) {
		if (value == null || fileId == null) {
			return false;
		}
		if (value instanceof String) {
			return fileId.equals(value);
		}
		if (value instanceof Collection<?>) {
			for (Object item : (Collection<?>) value) {
				if (containsAttachmentId(item, fileId)) {
					return true;
				}
			}
			return false;
		}
		if (value instanceof Map<?, ?>) {
			for (Object item : ((Map<?, ?>) value).values()) {
				if (containsAttachmentId(item, fileId)) {
					return true;
				}
			}
		}
		return false;
	}

	/** 获取文件后缀；返回 文件后缀 */
	private String getFileExtension(String fileName) {
		if (fileName == null) {
			return null;
		}
		String extension = null;
		int i = fileName.lastIndexOf('.');
		if (i > 0) {
			extension = fileName.substring(i + 1);
		}
		return extension;
	}

	private String getFileNameWithoutSuffix(String fileName) {
		if (fileName == null) {
			return null;
		}
		String fileNameWithoutSuffix = null;
		int i = fileName.lastIndexOf('.');
		if (i > 0) {
			fileNameWithoutSuffix = fileName.substring(0, i);
		}
		return fileNameWithoutSuffix;
	}

	private String sanitizeZipEntryName(String fileName, String fallbackName) {
		String normalized = StringUtils.hasText(fileName) ? fileName.replace('\\', '/') : fallbackName;
		int lastSeparator = normalized.lastIndexOf('/');
		if (lastSeparator >= 0) {
			normalized = normalized.substring(lastSeparator + 1);
		}
		StringBuilder safeName = new StringBuilder();
		for (int i = 0; i < normalized.length(); i++) {
			char ch = normalized.charAt(i);
			if (ch < 0x20 || ch == 0x7f || ch == ':' || ch == '*' || ch == '?' || ch == '"' || ch == '<' || ch == '>'
					|| ch == '|') {
				safeName.append('_');
			}
			else {
				safeName.append(ch);
			}
		}
		String result = safeName.toString().replace("..", "_").trim();
		if (!StringUtils.hasText(result) || ".".equals(result) || "..".equals(result)) {
			result = fallbackName;
		}
		return result.length() > 200 ? result.substring(0, 200) : result;
	}

}
