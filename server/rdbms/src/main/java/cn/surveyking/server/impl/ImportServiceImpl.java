package cn.surveyking.server.impl;

import cn.surveyking.server.core.constant.AppConsts;
import cn.surveyking.server.core.constant.ErrorCode;
import cn.surveyking.server.core.uitls.InMemoryMultipartFile;
import cn.surveyking.server.core.exception.ErrorCodeException;
import cn.surveyking.server.core.importer.ImportFormatParser;
import cn.surveyking.server.core.importer.ImportKind;
import cn.surveyking.server.core.importer.MarkdownQuestionParser;
import cn.surveyking.server.core.importer.ImportParseRequest;
import cn.surveyking.server.core.importer.ExcelQuestionParser;
import cn.surveyking.server.core.importer.ImportPreview;
import cn.surveyking.server.core.importer.JsonQuestionParser;
import cn.surveyking.server.core.importer.QuestionImageUploader;
import cn.surveyking.server.core.importer.TextQuestionParser;
import cn.surveyking.server.core.importer.WordQuestionParser;
import cn.surveyking.server.domain.dto.FileView;
import cn.surveyking.server.domain.dto.PaperImportRecordRequest;
import cn.surveyking.server.domain.dto.SurveySchema;
import cn.surveyking.server.domain.dto.UploadFileRequest;
import cn.surveyking.server.service.ExportGuardService;
import cn.surveyking.server.service.FileService;
import cn.surveyking.server.service.ImportService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;
import org.springframework.web.multipart.MultipartFile;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;




@Slf4j
@Service
@RequiredArgsConstructor
public class ImportServiceImpl implements ImportService {

	private static final int MAX_TEXT_LENGTH = 200_000;

	private static final long MAX_FILE_SIZE = 10L * 1024 * 1024;

	private static final String PREVIEW_PREFIX = "/api/public/preview/";

	private final ExportGuardService exportGuardService;

	private final FileService fileService;

	@Autowired(required = false)
	private List<ImportFormatParser> customParsers;

	@Override
	public ImportPreview parse(ImportParseRequest request) {
		ImportKind kind = resolveKind(request);
		ImportPreview preview = tryCustomParsers(request, kind.name());
		if (preview == null) {
			switch (kind) {
				case text:
					preview = parseText(request.getText());
					break;
				case markdown:
					preview = parseMarkdown(request);
					break;
				case word:
					requireFile(request);
					requireDocx(request);
					preview = new WordQuestionParser(request.getFile()).parse();
					break;
				case excel:
					requireFile(request);
					preview = new ExcelQuestionParser(request.getFile()).parse();
					break;
				case json:
					requireFile(request);
					preview = new JsonQuestionParser(request.getFile()).parse();
					break;
				default:
					throw new ErrorCodeException(ErrorCode.FileParseError, "无法识别的导入格式");
			}
		}
		applyAttachments(preview);
		return preview;
	}

	private ImportPreview tryCustomParsers(ImportParseRequest request, String resolvedKind) {
		if (customParsers == null || customParsers.isEmpty()) {
			return null;
		}
		List<ImportFormatParser> ordered = new ArrayList<>(customParsers);
		ordered.sort(Comparator.comparingInt(ImportFormatParser::order));
		for (ImportFormatParser parser : ordered) {
			if (parser != null && parser.supports(request, resolvedKind)) {
				return parser.parse(request);
			}
		}
		return null;
	}

	private ImportPreview parseMarkdown(ImportParseRequest request) {
		String md = request.getText();
		if (!StringUtils.hasText(md) && request.getFile() != null && !request.getFile().isEmpty()) {
			requireFile(request);
			try {
				md = new String(request.getFile().getBytes(), StandardCharsets.UTF_8);
			}
			catch (Exception e) {
				throw new ErrorCodeException(ErrorCode.FileParseError, "读取 Markdown 文件失败");
			}
		}
		if (!StringUtils.hasText(md)) {
			throw new ErrorCodeException(ErrorCode.FileParseError, "请粘贴或上传 Markdown 题目内容");
		}
		if (md.length() > MAX_TEXT_LENGTH) {
			throw new ErrorCodeException(ErrorCode.FileParseError, "文本内容过长（上限 20 万字）");
		}
		ImportPreview preview = new MarkdownQuestionParser(md).parse();
		if (preview.getFlat() == null || preview.getFlat().isEmpty()) {
			throw new ErrorCodeException(ErrorCode.FileParseError, "未识别到题目，请检查 Markdown 分隔符与选项格式");
		}
		return preview;
	}

	/** 把解析时抽出的图片落成文件，并把题干里的旧图片地址或占位 token 换成新地址 */
	private void applyAttachments(ImportPreview preview) {
		Map<String, byte[]> attachments = preview.getAttachments();
		if (attachments == null || attachments.isEmpty()) {
			return;
		}
		Map<String, String> urls = new HashMap<>();
		int failedImages = 0;
		for (Map.Entry<String, byte[]> entry : attachments.entrySet()) {
			String ext = QuestionImageUploader.guessImageExtension(entry.getValue());
			if (ext == null) {
				continue;
			}
			try {
				UploadFileRequest upload = new UploadFileRequest();
				upload.setFile(new InMemoryMultipartFile("file", "import-image." + ext,
						QuestionImageUploader.mimeOf(ext), entry.getValue()));
				upload.setFileType(AppConsts.FileType.QUESTION_IMAGE);
				upload.setPublicRead(true);
				FileView view = fileService.upload(upload);
				if (view != null && StringUtils.hasText(view.getId())) {
					urls.put(entry.getKey(), "/api/public/preview/" + view.getId());
				}
			}
			catch (Exception ex) {
				failedImages++;
				log.warn("导入题目图片上传失败 token={}: {}", entry.getKey(), ex.getMessage(), ex);
			}
		}
		if (failedImages > 0) {
			List<ImportPreview.Warning> warnings = preview.getWarnings() == null ? new ArrayList<>()
					: new ArrayList<>(preview.getWarnings());
			warnings.add(ImportPreview.Warning.builder().level("warn").code("IMAGE_UPLOAD_FAILED")
					.message("有 " + failedImages + " 张题目图片上传失败，请检查文件存储或导入后重新上传").build());
			preview.setWarnings(warnings);
		}
		if (!urls.isEmpty()) {
			replaceImageRefs(preview.getTree(), urls);
			for (SurveySchema question : preview.getFlat()) {
				replaceImageRefs(question, urls);
			}
		}
		attachments.clear();
		for (SurveySchema question : preview.getFlat()) {
			syncOptionLabels(question);
		}
	}

	private void syncOptionLabels(SurveySchema schema) {
		if (schema == null || schema.getDataSource() == null || schema.getChildren() == null) {
			return;
		}
		for (SurveySchema.DataSource dataSource : schema.getDataSource()) {
			for (SurveySchema child : schema.getChildren()) {
				if (dataSource != null && child != null && dataSource.getValue() != null
						&& dataSource.getValue().equals(child.getId())) {
					dataSource.setLabel(child.getTitle());
					break;
				}
			}
		}
	}

	private void replaceImageRefs(SurveySchema node, Map<String, String> urls) {
		if (node == null) {
			return;
		}
		String title = node.getTitle();
		if (StringUtils.hasText(title)) {
			String replaced = title;
			for (Map.Entry<String, String> entry : urls.entrySet()) {
				String replacement = entry.getKey().startsWith(PREVIEW_PREFIX) ? entry.getValue()
						: QuestionImageUploader.imgHtml(entry.getValue());
				replaced = replaced.replace(entry.getKey(), replacement);
			}
			if (!replaced.equals(title)) {
				node.setTitle(replaced);
				if (node.getAttribute() == null) {
					node.setAttribute(new SurveySchema.Attribute());
				}
				node.getAttribute().setRichTitle(true);
			}
		}
		if (node.getChildren() != null) {
			for (SurveySchema child : node.getChildren()) {
				replaceImageRefs(child, urls);
			}
		}
	}

	private void requireFile(ImportParseRequest request) {
		if (request.getFile() == null || request.getFile().isEmpty()) {
			throw new ErrorCodeException(ErrorCode.FileParseError, "请上传要导入的文件");
		}
		if (request.getFile().getSize() > MAX_FILE_SIZE) {
			throw new ErrorCodeException(ErrorCode.FileParseError, "文件超过 10MB 限制");
		}
	}

	private void requireDocx(ImportParseRequest request) {
		String name = request.getFile().getOriginalFilename();
		if (name != null && name.toLowerCase(Locale.ROOT).endsWith(".doc")) {
			throw new ErrorCodeException(ErrorCode.FileParseError, "暂不支持 .doc 旧格式，请在 Word 里另存为 .docx 后重试");
		}
	}

	private ImportPreview parseText(String text) {
		if (!StringUtils.hasText(text)) {
			throw new ErrorCodeException(ErrorCode.FileParseError, "请粘贴需要导入的题目文本");
		}
		if (text.length() > MAX_TEXT_LENGTH) {
			throw new ErrorCodeException(ErrorCode.FileParseError, "文本内容过长（上限 20 万字）");
		}
		ImportPreview preview = new TextQuestionParser(text).parse();
		if (preview.getFlat() == null || preview.getFlat().isEmpty()) {
			throw new ErrorCodeException(ErrorCode.FileParseError, "未识别到题目，请检查题型标记与空行分隔");
		}
		return preview;
	}

	private ImportKind resolveKind(ImportParseRequest request) {
		ImportKind kind = ImportKind.from(request.getKind());
		if (kind != ImportKind.auto) {
			return kind;
		}
		MultipartFile file = request.getFile();
		if (file == null || file.isEmpty()) {
			return ImportKind.text;
		}
		if (file.getSize() > MAX_FILE_SIZE) {
			throw new ErrorCodeException(ErrorCode.FileParseError, "文件超过 10MB 限制");
		}
		String name = file.getOriginalFilename() == null ? "" : file.getOriginalFilename().toLowerCase(Locale.ROOT);
		if (name.endsWith(".docx") || name.endsWith(".doc")) {
			return ImportKind.word;
		}
		if (name.endsWith(".xlsx") || name.endsWith(".xls")) {
			return ImportKind.excel;
		}
		if (name.endsWith(".json")) {
			return ImportKind.json;
		}
		if (name.endsWith(".md") || name.endsWith(".markdown")) {
			return ImportKind.markdown;
		}
		return ImportKind.text;
	}

	@Override
	public void recordPaperImport(PaperImportRecordRequest request) {
		if (request == null || !StringUtils.hasText(request.getProjectId())) {
			return;
		}
		String source = StringUtils.hasText(request.getSource()) ? request.getSource() : "未知来源";
		int total = request.getTotal() == null ? 0 : request.getTotal();
		exportGuardService.record("IMPORT_PROJECT", request.getProjectId(), null,
				"导入试卷：" + source + "，共 " + total + " 题");
	}

}