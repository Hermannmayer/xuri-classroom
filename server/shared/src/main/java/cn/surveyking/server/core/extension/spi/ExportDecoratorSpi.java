// 定义导出文件页脚与水印装饰扩展点 SPI。
package cn.surveyking.server.core.extension.spi;

/** 为 Excel / PDF / Word 导出产物提供统一页脚与可选水印配置。 */
public interface ExportDecoratorSpi {

	ExportFooterSpec footer(ExportContext ctx);

	WatermarkSpec watermark(ExportContext ctx);

	record ExportContext(String projectId, String projectName, String exportType, String operatorId) {
	}

	record ExportFooterSpec(String text, boolean visible) {
		public static ExportFooterSpec defaultOpenSource() {
			return new ExportFooterSpec("由 旭日云课堂 生成", true);
		}
	}

	record WatermarkSpec(String text, float opacity) {
	}

}
