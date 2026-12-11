// 商业化特性开关服务：统一管理 ai / schedule / advancedReport / whiteLabel 等模块启用状态。
package cn.surveyking.server.service;

import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Map;

@Slf4j
@Service
public class FeatureFlagService {

	@Value("${sk.features.ai:true}")
	private boolean aiEnabled;

	@Value("${sk.features.schedule:true}")
	private boolean scheduleEnabled;

	@Value("${sk.features.advanced-report:true}")
	private boolean advancedReportEnabled;

	@Value("${sk.features.white-label:true}")
	private boolean whiteLabelEnabled;

	public boolean isEnabled(String featureKey) {
		if (!StringUtils.hasText(featureKey)) {
			return true;
		}
		return switch (featureKey.trim()) {
			case "ai" -> aiEnabled;
			case "schedule" -> scheduleEnabled;
			case "advancedReport", "advanced-report" -> advancedReportEnabled;
			case "whiteLabel", "white-label" -> whiteLabelEnabled;
			default -> {
				log.warn("未知特性开关: {}", featureKey);
				yield false;
			}
		};
	}

	public Map<String, Boolean> getAllFeatures() {
		Map<String, Boolean> flags = new LinkedHashMap<>();
		flags.put("ai", Boolean.valueOf(aiEnabled));
		flags.put("schedule", Boolean.valueOf(scheduleEnabled));
		flags.put("advancedReport", Boolean.valueOf(advancedReportEnabled));
		flags.put("whiteLabel", Boolean.valueOf(whiteLabelEnabled));
		return Collections.unmodifiableMap(flags);
	}

}
