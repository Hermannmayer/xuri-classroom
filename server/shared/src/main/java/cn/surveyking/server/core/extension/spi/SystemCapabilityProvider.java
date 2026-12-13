// 定义系统能力与品牌元信息提供者 SPI，默认返回开源版标识。
package cn.surveyking.server.core.extension.spi;

import java.util.List;

/** 向前端与导出链路提供已启用能力列表与品牌署名信息。 */
public interface SystemCapabilityProvider {

	List<String> enabledFeatures();

	BrandMeta brandMeta();

	record BrandMeta(String appName, String titleSuffix, String footerText, boolean showFooter, String logoUrl) {
		public static BrandMeta defaultOpenSource() {
			return new BrandMeta("旭日云课堂", " - 旭日云课堂", "旭日云课堂", true, "");
		}
	}

}
