// 商业化特性开关服务：统一管理 ai / schedule / advancedReport / whiteLabel 等模块启用状态。
package cn.surveyking.server.service;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Map;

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
			default -> true;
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
