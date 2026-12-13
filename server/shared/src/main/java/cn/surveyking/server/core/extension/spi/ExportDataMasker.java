// 定义导出字段脱敏扩展点 SPI。
package cn.surveyking.server.core.extension.spi;

/** 在写出导出明细前对指定字段值执行可选脱敏转换。 */
public interface ExportDataMasker {

	Object mask(String fieldType, Object value, MaskContext ctx);

	record MaskContext(String projectId, String exportType, String operatorId) {
	}

}
