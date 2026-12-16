// 商业化特性开关服务：统一管理 ai / advancedReport / whiteLabel 及 SPI 扩展模块（如 Pro schedule）启用状态。
package cn.surveyking.server.service;

import cn.surveyking.server.core.extension.spi.SystemCapabilityProvider;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

@Slf4j
@Service
@RequiredArgsConstructor
public class FeatureFlagService {

	private final SystemCapabilityProvider capabilityProvider;

	@Value("${sk.features.ai:true}")
	private boolean aiEnabled;

	@Value("${sk.features.advanced-report:true}")
	private boolean advancedReportEnabled;

	@Value("${sk.features.white-label:true}")
	private boolean whiteLabelEnabled;

	private static String normalizeKey(String key) {
		return key == null ? "" : key.trim().replace("-", "").toLowerCase(Locale.ROOT);
	}

	private boolean isEnabledByCapabilityProvider(String featureKey) {
		List<String> provided = capabilityProvider.enabledFeatures();
		if (provided == null || provided.isEmpty()) {
			return false;
		}
		String target = normalizeKey(featureKey);
		return provided.stream().anyMatch(item -> target.equals(normalizeKey(item)));
	}

	public boolean isEnabled(String featureKey) {
		if (!StringUtils.hasText(featureKey)) {
			return true;
		}
		return switch (featureKey.trim()) {
			case "ai" -> aiEnabled;
			case "advancedReport", "advanced-report" -> advancedReportEnabled;
			case "whiteLabel", "white-label" -> whiteLabelEnabled;
			default -> {
				if (isEnabledByCapabilityProvider(featureKey)) {
					yield true;
				}
				log.warn("未知特性开关: {}", featureKey);
				yield false;
			}
		};
	}

	public Map<String, Boolean> getAllFeatures() {
		Map<String, Boolean> flags = new LinkedHashMap<>();
		flags.put("ai", Boolean.valueOf(aiEnabled));
		flags.put("advancedReport", Boolean.valueOf(advancedReportEnabled));
		flags.put("whiteLabel", Boolean.valueOf(whiteLabelEnabled));
		List<String> provided = capabilityProvider.enabledFeatures();
		if (provided != null) {
			for (String item : provided) {
				if (StringUtils.hasText(item)) {
					flags.putIfAbsent(item.trim(), Boolean.TRUE);
				}
			}
		}
		return Collections.unmodifiableMap(flags);
	}

}
