package cn.surveyking.server.core.extension.spi;

import java.util.Map;

/**
 * 演示环境可选扩展 SPI：供外部扩展模块按渠道参数注入附加状态信息，开源版默认返回 null。
 */
public interface DemoExtensionProvider {

	default Map<String, Object> extraStatus(String channelRef) {
		return null;
	}

}
