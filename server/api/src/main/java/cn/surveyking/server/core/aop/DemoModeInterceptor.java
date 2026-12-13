// 演示环境保护拦截器：在 xuri.demo.enabled=true 时按精确路由规则拦截高危操作、超限上传与防灌水写入。
package cn.surveyking.server.core.aop;

import cn.surveyking.server.core.exception.DemoRestrictedException;
import cn.surveyking.server.domain.dto.SystemInfo;
import cn.surveyking.server.mapper.ProjectMapper;
import cn.surveyking.server.mapper.RepoMapper;
import cn.surveyking.server.mapper.TemplateMapper;
import cn.surveyking.server.mapper.UserMapper;
import cn.surveyking.server.service.SystemService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Configuration;
import org.springframework.util.StringUtils;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.multipart.MultipartHttpServletRequest;
import org.springframework.web.servlet.HandlerInterceptor;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

import java.util.Set;

@Configuration
@RequiredArgsConstructor
public class DemoModeInterceptor implements HandlerInterceptor, WebMvcConfigurer {

	private static final long MAX_DEMO_UPLOAD_BYTES = 2L * 1024L * 1024L;

	private static final long MAX_DEMO_RECORDS = 80L;

	private static final Set<String> SYSTEM_CONFIG_URIS = Set.of(
			"/system/update",
			"/system/aiSetting",
			"/system/aiModels",
			"/system/oauthSetting",
			"/system/oauthSetting/test",
			"/system/protection");

	private static final Set<String> ROLE_MUTATION_URIS = Set.of(
			"/system/role/create",
			"/system/role/update",
			"/system/role/delete");

	private static final Set<String> FILE_ADMIN_URIS = Set.of(
			"/file/policy",
			"/file/purge",
			"/file/purge/batch",
			"/file/manageDelete");

	private static final Set<String> UPLOAD_CAP_URIS = Set.of(
			"/file/create",
			"/file/ingest",
			"/user/avatar");

	private static final Set<String> AI_SANDBOX_URIS = Set.of(
			"/ai/paper/apply",
			"/ai/notice/draft",
			"/ai/question/rewrite",
			"/ai/grade/suggest",
			"/ai/report/summary",
			"/ai/chat");

	private final SystemService systemService;

	private final ProjectMapper projectMapper;

	private final UserMapper userMapper;

	private final RepoMapper repoMapper;

	private final TemplateMapper templateMapper;

	@Value("${api.prefix:/api}")
	private String apiPrefix;

	@Value("${xuri.demo.enabled:false}")
	private boolean demoMode;

	@Override
	public void addInterceptors(InterceptorRegistry registry) {
		registry.addInterceptor(this).addPathPatterns(normalizedPrefix() + "/**");
	}

	@Override
	public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) {
		if (!demoMode) {
			return true;
		}
		String method = request.getMethod();
		String path = stripApiPrefix(request.getRequestURI());

		if ("GET".equalsIgnoreCase(method)) {
			if ("/system/backup".equals(path) || "/system/logs/export".equals(path)) {
				throw new DemoRestrictedException("演示环境不开放全站备份与系统日志导出");
			}
			return true;
		}

		if ("DELETE".equalsIgnoreCase(method)) {
			if (path.startsWith("/system/api-token")) {
				throw new DemoRestrictedException("演示环境已锁定该运维操作");
			}
			return true;
		}

		if (!"POST".equalsIgnoreCase(method) && !"PUT".equalsIgnoreCase(method)) {
			return true;
		}

		if (SYSTEM_CONFIG_URIS.contains(path)) {
			throw new DemoRestrictedException("演示环境已锁定系统配置修改，正式部署后可自由配置");
		}
		if ("/system/backup/restore".equals(path)) {
			throw new DemoRestrictedException("演示环境不开放全站备份与系统日志导出");
		}
		if (ROLE_MUTATION_URIS.contains(path)) {
			throw new DemoRestrictedException("演示环境已锁定角色权限体系");
		}
		if ("/system/dept/delete".equals(path)) {
			String deptId = request.getParameter("id");
			if (isProtectedDemoDeptId(deptId)) {
				throw new DemoRestrictedException("演示环境内置演示班级不可删除，可新建测试班级体验");
			}
		}
		if (path.startsWith("/system/api-token")
				|| "/system/schema/upgrade".equals(path)
				|| "/system/local-reset-admin".equals(path)) {
			throw new DemoRestrictedException("演示环境已锁定该运维操作");
		}
		if (FILE_ADMIN_URIS.contains(path)) {
			throw new DemoRestrictedException("演示环境已锁定存储策略与物理清理操作");
		}
		if (UPLOAD_CAP_URIS.contains(path) && isUploadTooLarge(request)) {
			throw new DemoRestrictedException("演示环境单文件上传限制为 2MB 以内");
		}
		if ("POST".equalsIgnoreCase(method)) {
			checkDemoRecordLimit(path);
		}
		if ("POST".equalsIgnoreCase(method) && path.contains("/ai/") && !AI_SANDBOX_URIS.contains(path)
				&& !hasDemoAiKey()) {
			throw new DemoRestrictedException("演示环境未开启真实模型调用");
		}
		return true;
	}

	private void checkDemoRecordLimit(String path) {
		long count;
		if ("/project/create".equals(path)) {
			count = safeCount(projectMapper.selectCount(null));
		}
		else if ("/system/user/create".equals(path)) {
			count = safeCount(userMapper.selectCount(null));
		}
		else if ("/repo/create".equals(path)) {
			count = safeCount(repoMapper.selectCount(null));
		}
		else if ("/template/create".equals(path)) {
			count = safeCount(templateMapper.selectCount(null));
		}
		else {
			return;
		}
		if (count >= MAX_DEMO_RECORDS) {
			throw new DemoRestrictedException("演示环境体验数据已达上限，将于每日定时重置");
		}
	}

	private long safeCount(Long value) {
		return value == null ? 0L : value;
	}

	private boolean isProtectedDemoDeptId(String deptId) {
		if (!StringUtils.hasText(deptId)) {
			return false;
		}
		String trimmed = deptId.trim();
		return "1".equals(trimmed) || trimmed.startsWith("demo_class_");
	}

	private String normalizedPrefix() {
		if (!StringUtils.hasText(apiPrefix)) {
			return "/api";
		}
		return apiPrefix.endsWith("/") ? apiPrefix.substring(0, apiPrefix.length() - 1) : apiPrefix;
	}

	private String stripApiPrefix(String uri) {
		if (uri == null) {
			return "";
		}
		String prefix = normalizedPrefix();
		if (uri.startsWith(prefix)) {
			return uri.substring(prefix.length());
		}
		return uri;
	}

	private boolean isUploadTooLarge(HttpServletRequest request) {
		if (request.getContentLengthLong() > MAX_DEMO_UPLOAD_BYTES) {
			return true;
		}
		if (request instanceof MultipartHttpServletRequest multipartRequest) {
			for (MultipartFile file : multipartRequest.getFileMap().values()) {
				if (file != null && file.getSize() > MAX_DEMO_UPLOAD_BYTES) {
					return true;
				}
			}
		}
		return false;
	}

	private boolean hasDemoAiKey() {
		SystemInfo.AiSetting aiSetting = systemService.getSystemAiSetting();
		if (aiSetting == null) {
			return false;
		}
		return StringUtils.hasText(aiSetting.getApiKey()) || StringUtils.hasText(aiSetting.getToken());
	}

}
