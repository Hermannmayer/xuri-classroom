// 定义系统能力与品牌元信息提供者 SPI，默认返回开源版标识。
package cn.surveyking.server.core.extension.spi;

import java.util.List;

/** 向前端与导出链路提供已启用能力列表与品牌署名信息。 */
public interface SystemCapabilityProvider {

	List<String> enabledFeatures();

	BrandMeta brandMeta();

	/** 整站备份文件名安全前缀（仅 ASCII 字母/数字/连字符），商业版可按品牌自定义 */
	default String backupFilePrefix() {
		return "xuri-classroom";
	}

	record BrandMeta(String appName, String titleSuffix, String footerText, boolean showFooter, String logoUrl) {
		public static BrandMeta defaultOpenSource() {
			return new BrandMeta("旭日云课堂", " - 旭日云课堂", "旭日云课堂", true, "");
		}
	}

}
