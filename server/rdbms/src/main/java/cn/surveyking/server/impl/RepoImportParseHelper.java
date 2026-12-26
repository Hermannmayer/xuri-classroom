// 题库 Word、文本、Excel 模板导入解析与内嵌图片挂载辅助。
package cn.surveyking.server.impl;

import cn.surveyking.server.core.constant.ErrorCode;
import cn.surveyking.server.core.constant.ProjectModeEnum;
import cn.surveyking.server.core.exception.ErrorCodeException;
import cn.surveyking.server.core.importer.ExcelRowImages;
import cn.surveyking.server.core.importer.ImportPreview;
import cn.surveyking.server.core.importer.QuestionImageUploader;
import cn.surveyking.server.core.importer.TextQuestionParser;
import cn.surveyking.server.core.importer.WordQuestionParser;
import cn.surveyking.server.core.uitls.ExcelImportSecurity;
import cn.surveyking.server.core.uitls.RepoTemplateExcelParseHelper;
import cn.surveyking.server.core.uitls.SchemaHelper;
import cn.surveyking.server.domain.dto.SurveySchema;
import cn.surveyking.server.domain.dto.TemplateRequest;
import cn.surveyking.server.domain.model.Template;
import cn.surveyking.server.service.FileService;
import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import lombok.SneakyThrows;
import lombok.extern.slf4j.Slf4j;
import org.springframework.util.StringUtils;
import org.springframework.web.multipart.MultipartFile;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

@Slf4j
final class RepoImportParseHelper {

	private RepoImportParseHelper() {
	}

	static List<TemplateRequest> parseWordToTemplate(MultipartFile file, String repoId, FileService fileService,
			TemplateServiceImpl templateService) {
		ImportPreview preview = new WordQuestionParser(file).parse();
		Map<String, String> urls = new HashMap<>();
		if (preview.getAttachments() != null) {
			preview.getAttachments().forEach((token, data) -> {
				String url = QuestionImageUploader.uploadPreviewUrl(fileService, data);
				if (url != null) {
					urls.put(token, url);
				}
			});
		}
		List<TemplateRequest> templates = new ArrayList<>();
		int serial = maxSerialNo(repoId, templateService);
		for (SurveySchema schema : preview.getFlat()) {
			resolveImageTokens(schema, urls);
			templates.add(TemplateRequest.builder().serialNo(String.valueOf(++serial))
					.mode(ProjectModeEnum.exam).name(SchemaHelper.trimHtmlTag(schema.getTitle()))
					.chapter(schema.getChapter()).difficulty(schema.getDifficulty()).template(schema).build());
		}
		if (templates.isEmpty()) {
			throw new ErrorCodeException(ErrorCode.FileParseError, "未识别到题目，请检查 Word 模板格式");
		}
		return templates;
	}

	static void resolveImageTokens(SurveySchema node, Map<String, String> urls) {
		if (node == null) {
			return;
		}
		String title = node.getTitle();
		if (title != null && title.contains("[[IMG:")) {
			for (Map.Entry<String, String> entry : urls.entrySet()) {
				title = title.replace(entry.getKey(), QuestionImageUploader.imgHtml(entry.getValue()));
			}
			boolean hasImage = title.contains("<img");
			title = title.replaceAll("\\s*\\[\\[IMG:\\d+\\]\\]", "").trim();
			node.setTitle(title);
			if (hasImage) {
				if (node.getAttribute() == null) {
					node.setAttribute(new SurveySchema.Attribute());
				}
				node.getAttribute().setRichTitle(true);
			}
		}
		if (node.getChildren() != null) {
			node.getChildren().forEach(child -> resolveImageTokens(child, urls));
		}
		if (node.getDataSource() != null && node.getChildren() != null) {
			for (SurveySchema.DataSource dataSource : node.getDataSource()) {
				node.getChildren().stream()
						.filter(child -> dataSource != null && dataSource.getValue() != null
								&& dataSource.getValue().equals(child.getId()))
						.findFirst().ifPresent(child -> dataSource.setLabel(child.getTitle()));
			}
		}
	}

	static int maxSerialNo(String repoId, TemplateServiceImpl templateService) {
		if (!StringUtils.hasText(repoId)) {
			return 0;
		}
		return templateService
				.list(Wrappers.<Template>lambdaQuery().eq(Template::getRepoId, repoId).select(Template::getSerialNo))
				.stream().map(Template::getSerialNo).filter(s -> s != null && s.matches("\\d{1,9}"))
				.mapToInt(Integer::parseInt).max().orElse(0);
	}

	static List<TemplateRequest> parseTextToTemplate(String text, String repoId, TemplateServiceImpl templateService) {
		if (!StringUtils.hasText(text)) {
			throw new ErrorCodeException(ErrorCode.FileParseError, "请提供要导入的题目文本");
		}
		ImportPreview preview = new TextQuestionParser(text).parse();
		List<TemplateRequest> templates = new ArrayList<>();
		int serial = maxSerialNo(repoId, templateService);
		for (SurveySchema schema : preview.getFlat()) {
			templates.add(TemplateRequest.builder().serialNo(String.valueOf(++serial))
					.mode(ProjectModeEnum.exam).name(SchemaHelper.trimHtmlTag(schema.getTitle()))
					.chapter(schema.getChapter()).difficulty(schema.getDifficulty()).template(schema).build());
		}
		if (templates.isEmpty()) {
			throw new ErrorCodeException(ErrorCode.FileParseError, "未识别到题目，请检查文本格式");
		}
		return templates;
	}

	@SneakyThrows
	static List<TemplateRequest> parseExcelToTemplate(MultipartFile file, FileService fileService) {
		ExcelImportSecurity.validateFile(file);
		ExcelRowImages rowImages = readExcelImages(file);
		RepoTemplateExcelParseHelper helper = new RepoTemplateExcelParseHelper(file, rowImages);
		List<TemplateRequest> templates = helper.parse();
		attachExcelRowImages(rowImages, templates, fileService);
		for (RepoTemplateExcelParseHelper.ParseWarning warning : helper.getWarnings()) {
			log.warn("题库导入提示：{}", warning.getMessage());
		}
		return templates;
	}

	private static ExcelRowImages readExcelImages(MultipartFile file) {
		try {
			ExcelRowImages rowImages = ExcelRowImages.read(file.getBytes());
			for (ExcelRowImages.Warning warning : rowImages.getWarnings()) {
				log.warn("题库导入提示：{}", warning.getMessage());
			}
			return rowImages;
		}
		catch (Exception e) {
			log.warn("题库导入：读取 Excel 内嵌图片失败，已按无图片导入：{}", e.getMessage());
			return ExcelRowImages.empty();
		}
	}

	private static void attachExcelRowImages(ExcelRowImages rowImages, List<TemplateRequest> templates,
			FileService fileService) {
		int attached = QuestionImageUploader.attachRowImages(fileService, templates, rowImages);
		if (attached > 0) {
			log.info("题库导入：已把 {} 张 Excel 内嵌图片挂到选项/题干", attached);
		}
	}

}
