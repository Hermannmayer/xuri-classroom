package cn.surveyking.server.core.importer;

/**
 * 可插拔题库/试卷导入格式解析器（默认空实现，供扩展模块注册自定义格式）。
 */
public interface ImportFormatParser {

	/** 格式标识，例如 zip / aiken / gift / excel_mapped / word_enhanced */
	String kind();

	/** 解析器优先级，数值越小越先匹配（扩展解析器可覆盖默认行为） */
	default int order() {
		return 100;
	}

	boolean supports(ImportParseRequest request, String resolvedKind);

	ImportPreview parse(ImportParseRequest request);

}
