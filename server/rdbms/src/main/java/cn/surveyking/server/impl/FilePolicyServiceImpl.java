package cn.surveyking.server.impl;

import cn.surveyking.server.core.uitls.SecurityContextUtils;
import cn.surveyking.server.domain.dto.SystemInfo;
import cn.surveyking.server.domain.dto.SystemInfoRequest;
import cn.surveyking.server.service.FilePolicyService;
import cn.surveyking.server.service.SystemService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/** 文件策略读写：规则存在 t_sys_info 的 setting JSON 里，不单独建表 */
@Slf4j
@Service
@RequiredArgsConstructor
public class FilePolicyServiceImpl implements FilePolicyService {

	private static final String ROLE_TEACHER = "ROLE_teacher";

	private final SystemService systemService;

	@Override
	public SystemInfo.FilePolicy getPolicy() {
		try {
			SystemInfo info = systemService.getSystemInfo();
			SystemInfo.SystemSetting setting = info == null ? null : info.getSetting();
			SystemInfo.FilePolicy policy = setting == null ? null : setting.getFilePolicy();
			if (policy == null) {
				return emptyPolicy();
			}
			if (policy.getPersonal() == null) {
				policy.setPersonal(new SystemInfo.FilePolicy.FilePolicyRule());
			}
			if (policy.getTeacher() == null) {
				policy.setTeacher(new SystemInfo.FilePolicy.FilePolicyRule());
			}
			if (policy.getCourse() == null) {
				policy.setCourse(new SystemInfo.FilePolicy.FilePolicyRule());
			}
			if (policy.getImagePolicy() == null) {
				policy.setImagePolicy(defaultImagePolicy());
			}
			return policy;
		}
		catch (RuntimeException ex) {
			log.debug("读取文件策略失败，按未配置处理", ex);
			return emptyPolicy();
		}
	}

	@Override
	public void savePolicy(SystemInfo.FilePolicy policy) {
		SystemInfo.FilePolicy normalized = emptyPolicy();
		normalized.setPersonal(normalizeRule(policy == null ? null : policy.getPersonal()));
		normalized.setTeacher(normalizeRule(policy == null ? null : policy.getTeacher()));
		normalized.setCourse(normalizeRule(policy == null ? null : policy.getCourse()));
		normalized.setImagePolicy(normalizeImagePolicy(policy == null ? null : policy.getImagePolicy()));
		SystemInfo.SystemSetting setting = new SystemInfo.SystemSetting();
		setting.setFilePolicy(normalized);
		SystemInfoRequest request = new SystemInfoRequest();
		request.setSetting(setting);
		systemService.updateSystemInfo(request);
	}

	@Override
	public SystemInfo.FilePolicy.FilePolicyRule effectiveRule(String scene) {
		SystemInfo.FilePolicy policy = getPolicy();
		SystemInfo.FilePolicy.FilePolicyRule rule = switch (scene == null ? "" : scene) {
			case SCENE_TEACHER -> policy.getTeacher();
			case SCENE_COURSE -> policy.getCourse();
			default -> policy.getPersonal();
		};
		SystemInfo.FilePolicy.FilePolicyRule effective = new SystemInfo.FilePolicy.FilePolicyRule();
		if (rule != null) {
			effective.setMaxFileSizeMb(rule.getMaxFileSizeMb());
			effective.setQuotaMb(rule.getQuotaMb());
			effective.setAllowedTypes(rule.getAllowedTypes() == null ? null : List.copyOf(rule.getAllowedTypes()));
		}
		return effective;
	}

	@Override
	public String currentScene() {
		if (SecurityContextUtils.isAdmin() || SecurityContextUtils.hasAuthority(ROLE_TEACHER)) {
			return SCENE_TEACHER;
		}
		return SCENE_PERSONAL;
	}

	private static SystemInfo.FilePolicy emptyPolicy() {
		SystemInfo.FilePolicy policy = new SystemInfo.FilePolicy();
		policy.setPersonal(new SystemInfo.FilePolicy.FilePolicyRule());
		policy.setTeacher(new SystemInfo.FilePolicy.FilePolicyRule());
		policy.setCourse(new SystemInfo.FilePolicy.FilePolicyRule());
		policy.setImagePolicy(defaultImagePolicy());
		return policy;
	}

	private static SystemInfo.FilePolicy.ImagePolicy defaultImagePolicy() {
		SystemInfo.FilePolicy.ImagePolicy image = new SystemInfo.FilePolicy.ImagePolicy();
		image.setEnabled(true);
		image.setMaxWidth(1920);
		image.setQuality(0.82);
		image.setSkipBelowKb(100);
		image.setKeepOriginal(false);
		return image;
	}

	private static SystemInfo.FilePolicy.ImagePolicy normalizeImagePolicy(SystemInfo.FilePolicy.ImagePolicy source) {
		SystemInfo.FilePolicy.ImagePolicy target = defaultImagePolicy();
		if (source == null) {
			return target;
		}
		if (source.getEnabled() != null) {
			target.setEnabled(source.getEnabled());
		}
		if (source.getMaxWidth() != null && source.getMaxWidth() >= 320 && source.getMaxWidth() <= 8192) {
			target.setMaxWidth(source.getMaxWidth());
		}
		if (source.getQuality() != null && source.getQuality() >= 0.4 && source.getQuality() <= 1.0) {
			target.setQuality(source.getQuality());
		}
		if (source.getSkipBelowKb() != null && source.getSkipBelowKb() >= 0) {
			target.setSkipBelowKb(source.getSkipBelowKb());
		}
		if (source.getKeepOriginal() != null) {
			target.setKeepOriginal(source.getKeepOriginal());
		}
		return target;
	}

	/** 规范化：负数当未配置；扩展名去点、转小写、去重，空列表当未配置 */
	private static SystemInfo.FilePolicy.FilePolicyRule normalizeRule(SystemInfo.FilePolicy.FilePolicyRule source) {
		SystemInfo.FilePolicy.FilePolicyRule target = new SystemInfo.FilePolicy.FilePolicyRule();
		if (source == null) {
			return target;
		}
		target.setMaxFileSizeMb(positiveOrNull(source.getMaxFileSizeMb()));
		target.setQuotaMb(positiveOrNull(source.getQuotaMb()));
		target.setAllowedTypes(normalizeTypes(source.getAllowedTypes()));
		return target;
	}

	private static Long positiveOrNull(Long value) {
		return value == null || value <= 0 ? null : value;
	}

	private static List<String> normalizeTypes(List<String> raw) {
		if (raw == null || raw.isEmpty()) {
			return null;
		}
		List<String> result = new ArrayList<>();
		for (String item : raw) {
			if (item == null) {
				continue;
			}
			String value = item.trim().toLowerCase(Locale.ROOT).replaceFirst("^\\.", "");
			if (!value.isEmpty() && !result.contains(value)) {
				result.add(value);
			}
		}
		return result.isEmpty() ? null : result;
	}
}
