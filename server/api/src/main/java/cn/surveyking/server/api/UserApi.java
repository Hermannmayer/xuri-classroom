package cn.surveyking.server.api;

import cn.surveyking.server.core.common.PaginationResponse;
import cn.surveyking.server.core.constant.ErrorCode;
import cn.surveyking.server.core.exception.ErrorCodeException;
import cn.surveyking.server.core.security.LoginAttemptLimiter;
import cn.surveyking.server.core.security.AuthenticationCookieService;
import cn.surveyking.server.core.uitls.RSAUtils;
import cn.surveyking.server.core.uitls.SecurityContextUtils;
import cn.surveyking.server.domain.dto.*;
import cn.surveyking.server.service.FileService;
import cn.surveyking.server.service.UserService;
import com.anji.captcha.model.common.ResponseModel;
import com.anji.captcha.model.vo.CaptchaVO;
import com.anji.captcha.service.CaptchaService;
import lombok.RequiredArgsConstructor;
import lombok.SneakyThrows;
import org.springframework.http.HttpCookie;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.authentication.AccountStatusException;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.util.StringUtils;
import org.springframework.web.bind.annotation.*;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.springframework.web.multipart.MultipartFile;





@RestController
@RequiredArgsConstructor
@RequestMapping("${api.prefix}")
public class UserApi {

	private final UserService userService;

	private final AuthenticationManager authenticationManager;

	private final AuthenticationCookieService authenticationCookieService;

	private final LoginAttemptLimiter loginAttemptLimiter;

	private final cn.surveyking.server.core.security.RateLimiter rateLimiter;

	private final cn.surveyking.server.core.audit.AuditRecorder auditRecorder;

	private final FileService fileService;

	@PostMapping("/public/login")
	public ResponseEntity login(@RequestBody @Valid AuthRequest request, HttpServletRequest httpRequest) {
		userService.validateCaptcha(request);


		String clientAddress = cn.surveyking.server.core.uitls.IPUtils.getClientIpAddress(httpRequest);
		if (!loginAttemptLimiter.isAllowed(request.getUsername(), clientAddress)) {
			throw new ErrorCodeException(ErrorCode.UsernameOrPasswordError);
		}
		Authentication authentication;
		try {
			String decryptPwd = RSAUtils.decrypt(request.getPassword());
			authentication = new UsernamePasswordAuthenticationToken(request.getUsername(), decryptPwd);
			Authentication authenticate = authenticationManager.authenticate(authentication);
			UserInfo user = (UserInfo) authenticate.getPrincipal();
			loginAttemptLimiter.recordSuccess(request.getUsername(), clientAddress);


			auditRecorder.record("AUTH_LOGIN", user.getUserId(), loginTargetName(user, request.getUsername()),
					"登录成功 username=" + request.getUsername() + " ip=" + clientAddress, true, null,
					user.getUserId());
			String token = authenticationCookieService.createToken(user.getUserId());
			HttpCookie cookie = authenticationCookieService.createCookie(token, httpRequest);
			org.slf4j.LoggerFactory.getLogger(UserApi.class).info("登录成功 userId={} username={} ip={}",
					user.getUserId(), request.getUsername(), clientAddress);
			return ResponseEntity.ok().header(HttpHeaders.SET_COOKIE, cookie.toString())
					.header(HttpHeaders.AUTHORIZATION, token).build();
		}
		catch (AccountStatusException e) {
			boolean pendingApproval = false;
			try {
				org.springframework.security.core.userdetails.UserDetails details = userService
						.loadUserByUsername(request.getUsername());
				if (details instanceof UserInfo ui && Integer.valueOf(0).equals(ui.getStatus())) {
					pendingApproval = true;
				}
			}
			catch (Exception ignored) {
				// 读取状态失败时回退为停用提示
			}
			org.slf4j.LoggerFactory.getLogger(UserApi.class).warn("登录被拒 username={} ip={} reason={} pending={}",
					request.getUsername(), clientAddress, e.getClass().getSimpleName(), pendingApproval);
			auditRecorder.record("AUTH_LOGIN_FAILED", null, loginTargetName(null, request.getUsername()),
					(pendingApproval ? "待审核账号尝试登录" : "停用账号尝试登录") + " username=" + request.getUsername() + " ip="
							+ clientAddress,
					false, e.getMessage());
			throw new ErrorCodeException(pendingApproval ? ErrorCode.AccountPendingApproval : ErrorCode.AccountDisabled);
		}
		catch (Exception e) {
			org.slf4j.LoggerFactory.getLogger(UserApi.class).warn("登录失败 username={} ip={} reason={}",
					request.getUsername(), clientAddress, e.getClass().getSimpleName());
			loginAttemptLimiter.recordFailure(request.getUsername(), clientAddress);

			auditRecorder.record("AUTH_LOGIN_FAILED", null, loginTargetName(null, request.getUsername()),
					"登录失败 username=" + request.getUsername() + " ip=" + clientAddress, false, e.getMessage());
			throw new ErrorCodeException(ErrorCode.UsernameOrPasswordError);
		}
	}

	@PostMapping("/public/logout")
	public ResponseEntity logout(HttpServletRequest httpRequest) {
		jakarta.servlet.http.Cookie tokenCookie = org.springframework.web.util.WebUtils.getCookie(httpRequest,
				cn.surveyking.server.core.constant.AppConsts.TOKEN_NAME);
		if (tokenCookie != null && org.springframework.util.StringUtils.hasText(tokenCookie.getValue())) {
			try {
				cn.surveyking.server.core.security.JwtTokenUtil jwt = cn.surveyking.server.core.uitls.ContextHelper
						.getBean(cn.surveyking.server.core.security.JwtTokenUtil.class);
				if (jwt != null) {
					jwt.revokeToken(tokenCookie.getValue().trim());
				}
			}
			catch (Exception ignored) {
			}
		}
		HttpCookie cookie = authenticationCookieService.clearCookie(httpRequest);
		return ResponseEntity.ok().header(HttpHeaders.SET_COOKIE, cookie.toString()).build();
	}

	@PostMapping("/public/register")
	public void register(@RequestBody RegisterRequest request, HttpServletRequest httpRequest) {
		String clientAddress = cn.surveyking.server.core.uitls.IPUtils.getClientIpAddress(httpRequest);
		if (StringUtils.hasText(clientAddress)
				&& !rateLimiter.tryAcquire("register:ip:" + clientAddress, 10, 60_000L)) {
			throw new ErrorCodeException(ErrorCode.TOO_MANY_REQUESTS);
		}
		try {
			userService.register(request);
		}
		catch (ErrorCodeException e) {
			if (ErrorCode.UsernameExists.equals(e.getErrorCode())) {
				throw new ErrorCodeException(ErrorCode.RegisterError);
			}
			throw e;
		}
	}

	/** 注册页可选的班级：只返回开启了「开放注册」的班级，未登录可访问 */
	@GetMapping("/public/registerClasses")
	public List<RegisterClassView> getRegisterClasses() {
		return userService.getRegisterClasses();
	}

	/** 注册入口可用性：登录页只有 enabled=true 才显示「注册」 */
	@GetMapping("/public/registerOptions")
	public RegisterOptionsView getRegisterOptions() {
		return userService.getRegisterOptions();
	}

	@GetMapping("/currentUser")
	@PreAuthorize("isAuthenticated()")
	public UserInfo currentUser() {
		return userService.loadUserById(SecurityContextUtils.getUserId());
	}

	@GetMapping("/userOverview")
	@PreAuthorize("isAuthenticated()")
	public UserOverview userOverview() {
		return userService.getUserOverviewData();
	}

	@PostMapping("/user")
	@PreAuthorize("hasAuthority('user:update')")
	public UserInfo updateUser(@RequestBody UserProfileRequest request) {
		String userId = SecurityContextUtils.getUserId();
		userService.updateUserProfile(userId, request);
		return userService.loadUserById(SecurityContextUtils.getUserId());
	}

	@PostMapping("/user/avatar")
	@PreAuthorize("isAuthenticated()")
	public Map<String, String> uploadAvatar(@RequestParam("file") MultipartFile file) {
		UploadFileRequest uploadReq = new UploadFileRequest();
		uploadReq.setFile(file);
		uploadReq.setPublicUpload(false);
		uploadReq.setPublicRead(true);
		uploadReq.setAllowAvatarPublicRead(true);
		FileView view = fileService.upload(uploadReq);
		String avatarUrl = "/api/public/preview/" + view.getId();
		UserProfileRequest profileReq = new UserProfileRequest();
		profileReq.setAvatar(avatarUrl);
		userService.updateUserProfile(SecurityContextUtils.getUserId(), profileReq);
		return Map.of("id", view.getId(), "url", avatarUrl);
	}

	@GetMapping("/public/listRegisterRole")
	public List<RegisterRoleView> getRegisterRoles() {
		return userService.getRegisterRoles();
	}

	/** 导入用户 */
	@PostMapping("/importUser")
	@PreAuthorize("hasAnyAuthority('user:import','system:user:create','system:user:create:student','system:user:create:teacher') or hasRole('admin')")
	public void importUser(UserRequest request) {
		userService.importUser(request);
	}









	@PostMapping("/user/ui-zoom")
	@PreAuthorize("isAuthenticated()")
	public void updateUiZoom(@RequestBody UserRequest request) {
		userService.updateUiZoom(request);
	}




	@PostMapping("/user/ui-theme")
	@PreAuthorize("isAuthenticated()")
	public void updateUiTheme(@RequestBody UserRequest request) {
		userService.updateUiTheme(request);
	}

	@PostMapping("/user/ui-locale")
	@PreAuthorize("isAuthenticated()")
	public void updateUiLocale(@RequestBody UserRequest request) {
		userService.updateUiLocale(request);
	}

	@GetMapping("/listUserTask")
	@PreAuthorize("isAuthenticated()")
	public PaginationResponse<MyTaskView> myTask(MyTaskQuery query) {
		return userService.queryTask(query);
	}

	/** 查询历史任务 */
	@GetMapping("/listHistoryTask")
	@PreAuthorize("isAuthenticated()")
	public PaginationResponse<MyTaskView> myHistoryTask(MyTaskQuery query) {
		return userService.queryHistoryTask(query);
	}

	/** 登录审计的目标名：账号姓名缺失时退回登录名，保证有可读名称；返回 名称或 null */
	private static String loginTargetName(UserInfo user, String username) {
		String name = user == null ? null : user.getName();
		if (StringUtils.hasText(name)) {
			return name;
		}
		return StringUtils.hasText(username) ? username.trim() : null;
	}

}