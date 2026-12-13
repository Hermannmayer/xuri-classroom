package cn.surveyking.server.impl;

import cn.surveyking.server.core.constant.AppConsts;
import cn.surveyking.server.core.uitls.RSAUtils;
import cn.surveyking.server.domain.dto.SetupInitRequest;
import cn.surveyking.server.domain.dto.SetupStatusView;
import cn.surveyking.server.domain.dto.SystemInfo;
import cn.surveyking.server.domain.dto.SystemInfoRequest;
import cn.surveyking.server.domain.model.Account;
import cn.surveyking.server.mapper.AccountMapper;
import cn.surveyking.server.mapper.UserMapper;
import cn.surveyking.server.service.SetupService;
import cn.surveyking.server.service.SystemService;
import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import jakarta.validation.ValidationException;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

/** 首次部署初始化向导实现：已初始化或已改密站点自动锁定 */
@Service
@RequiredArgsConstructor
public class SetupServiceImpl implements SetupService {

	private final SystemService systemService;

	private final UserMapper userMapper;

	private final AccountMapper accountMapper;

	private final PasswordEncoder passwordEncoder;

	@Override
	public SetupStatusView getStatus() {
		SystemInfo info = systemService.getSystemInfo();
		SetupStatusView view = new SetupStatusView();
		view.setInitialized(isInitialized(info));
		view.setSiteName(info == null ? null : info.getName());
		view.setDescription(info == null ? null : info.getDescription());
		view.setVersion(info == null ? null : info.getVersion());
		view.setPublicKey(RSAUtils.DEFAULT_PUBLIC_KEY);
		return view;
	}

	@Override
	@Transactional(rollbackFor = Exception.class)
	public synchronized void init(SetupInitRequest request) {
		SystemInfo info = systemService.getSystemInfo();
		if (isInitialized(info)) {
			throw new AccessDeniedException("系统已完成初始化，禁止重复操作");
		}
		if (request == null || !StringUtils.hasText(request.getSiteName())) {
			throw new ValidationException("请填写站点名称");
		}
		String password = resolvePassword(request.getAdminPassword());
		if (!isStrongPassword(password)) {
			throw new ValidationException("管理员密码至少 8 位，需同时包含大写字母、小写字母和数字，且不能使用默认密码");
		}
		Account admin = findAdminAccount();
		if (admin == null) {
			throw new AccessDeniedException("未找到默认管理员账号");
		}
		admin.setAuthSecret(passwordEncoder.encode(password));
		accountMapper.updateById(admin);

		SystemInfoRequest sysReq = new SystemInfoRequest();
		sysReq.setId(info == null ? null : info.getId());
		sysReq.setName(request.getSiteName().trim());
		sysReq.setDescription(request.getDescription() == null ? "" : request.getDescription().trim());
		if (request.getRegisterEnabled() != null) {
			SystemInfo.RegisterInfo registerInfo = new SystemInfo.RegisterInfo();
			registerInfo.setRegisterEnabled(request.getRegisterEnabled());
			sysReq.setRegisterInfo(registerInfo);
		}
		SystemInfo.SystemSetting setting = new SystemInfo.SystemSetting();
		setting.setSetupCompleted(Boolean.TRUE);
		if (request.getCaptchaEnabled() != null) {
			setting.setCaptchaEnabled(request.getCaptchaEnabled());
		}
		sysReq.setSetting(setting);
		systemService.updateSystemInfo(sysReq);
	}

	private String resolvePassword(String raw) {
		if (!StringUtils.hasText(raw)) {
			return "";
		}
		String trimmed = raw.trim();
		try {
			return RSAUtils.decrypt(trimmed).trim();
		}
		catch (Exception ignored) {
			return trimmed;
		}
	}

	private boolean isInitialized(SystemInfo info) {
		if (info != null && info.getSetting() != null && Boolean.TRUE.equals(info.getSetting().getSetupCompleted())) {
			return true;
		}
		Long userCount = userMapper.selectCount(null);
		if (userCount != null && userCount > 1L) {
			return true;
		}
		Account admin = findAdminAccount();
		if (admin == null || !StringUtils.hasText(admin.getAuthSecret())) {
			return true;
		}
		return !passwordEncoder.matches("123456", admin.getAuthSecret());
	}

	@Override
	@Transactional(rollbackFor = Exception.class)
	public void resetAdminPassword(String newPassword) {
		if (!isStrongPassword(newPassword)) {
			throw new ValidationException("管理员密码至少 8 位，需同时包含大写字母、小写字母和数字");
		}
		Account admin = findAdminAccount();
		if (admin == null) {
			throw new ValidationException("未找到管理员账号");
		}
		admin.setAuthSecret(passwordEncoder.encode(newPassword.trim()));
		accountMapper.updateById(admin);
	}

	private static boolean isStrongPassword(String password) {
		if (!StringUtils.hasText(password) || password.length() < 8 || "123456".equals(password)) {
			return false;
		}
		boolean hasUpper = false;
		boolean hasLower = false;
		boolean hasDigit = false;
		for (char ch : password.toCharArray()) {
			if (Character.isUpperCase(ch)) {
				hasUpper = true;
			}
			else if (Character.isLowerCase(ch)) {
				hasLower = true;
			}
			else if (Character.isDigit(ch)) {
				hasDigit = true;
			}
		}
		return hasUpper && hasLower && hasDigit;
	}

	private Account findAdminAccount() {
		return accountMapper.selectOne(Wrappers.<Account>lambdaQuery()
				.eq(Account::getAuthType, AppConsts.AUTH_TYPE.PWD.name())
				.eq(Account::getAuthAccount, "admin")
				.last("limit 1"));
	}

}
