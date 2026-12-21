package cn.surveyking.server.core.config;

import cn.surveyking.server.core.security.JwtTokenFilter;
import cn.surveyking.server.core.security.PasswordEncoder;
import cn.surveyking.server.core.security.RateLimitFilter;
import cn.surveyking.server.core.security.RestAccessDeniedHandler;
import cn.surveyking.server.core.security.RestAuthenticationEntryPoint;
import cn.surveyking.server.core.uitls.IPUtils;
import cn.surveyking.server.core.extension.spi.PublicEndpointProvider;
import cn.surveyking.server.service.UserService;
import java.util.List;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.AuthenticationProvider;
import org.springframework.security.authentication.dao.DaoAuthenticationProvider;
import org.springframework.security.config.annotation.authentication.configuration.AuthenticationConfiguration;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.config.annotation.web.configurers.HeadersConfigurer;
import org.springframework.security.config.Customizer;
import org.springframework.security.web.header.writers.ReferrerPolicyHeaderWriter;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;
import org.springframework.web.filter.CorsFilter;

import java.util.ArrayList;

@EnableWebSecurity
@EnableMethodSecurity(securedEnabled = true, prePostEnabled = true)
@Configuration
@ConfigurationProperties("sk.security")
public class WebSecurityConfig {

	private final UrlTokenAuthentication urlTokenAuthentication = new UrlTokenAuthentication();

	private final Cors cors = new Cors();

	private String trustedProxies;

	private final JwtTokenFilter jwtTokenFilter;

	private final UserService userService;

	private final RestAuthenticationEntryPoint authenticationEntryPoint;

	private final RestAccessDeniedHandler accessDeniedHandler;

	private final RateLimitFilter rateLimitFilter;

	private final cn.surveyking.server.core.security.AccessLogFilter accessLogFilter;

	private final PublicEndpointProvider publicEndpointProvider;

	public WebSecurityConfig(JwtTokenFilter jwtTokenFilter, UserService userService,
			RestAuthenticationEntryPoint authenticationEntryPoint, RestAccessDeniedHandler accessDeniedHandler,
			RateLimitFilter rateLimitFilter,
			cn.surveyking.server.core.security.AccessLogFilter accessLogFilter,
			PublicEndpointProvider publicEndpointProvider) {
		this.jwtTokenFilter = jwtTokenFilter;
		this.userService = userService;
		this.authenticationEntryPoint = authenticationEntryPoint;
		this.accessDeniedHandler = accessDeniedHandler;
		this.rateLimitFilter = rateLimitFilter;
		this.accessLogFilter = accessLogFilter;
		this.publicEndpointProvider = publicEndpointProvider;

		// 使用默认 MODE_THREADLOCAL，避免线程池复用线程时把上一个用户的 SecurityContext 泄漏给后续任务；异步任务由 TaskDecorator 显式传递并清理
	}

	/** 账号密码登录用的认证提供者 */
	@Bean
	public AuthenticationProvider authenticationProvider(PasswordEncoder passwordEncoder) {

		DaoAuthenticationProvider provider = new DaoAuthenticationProvider(userService);
		provider.setPasswordEncoder(passwordEncoder);
		return provider;
	}

	/** 暴露给 UserApi / LoginFormValidator 手动认证使用 */
	@Bean
	public AuthenticationManager authenticationManager(AuthenticationConfiguration configuration) throws Exception {
		return configuration.getAuthenticationManager();
	}

	@Bean
	public SecurityFilterChain securityFilterChain(HttpSecurity http) throws Exception {

		http.headers(headers -> headers
			.frameOptions(HeadersConfigurer.FrameOptionsConfig::sameOrigin)
			.contentTypeOptions(Customizer.withDefaults())
			.referrerPolicy(rp -> rp.policy(ReferrerPolicyHeaderWriter.ReferrerPolicy.STRICT_ORIGIN_WHEN_CROSS_ORIGIN)));
		http.cors(corsConfigurer -> {
		});
		http.csrf(csrf -> csrf.disable());
		http.sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS));
		http.exceptionHandling(handling -> handling.authenticationEntryPoint(authenticationEntryPoint)
			.accessDeniedHandler(accessDeniedHandler));

		http.authorizeHttpRequests(registry -> {
			registry.requestMatchers("/api/public/**")
				.permitAll()
				.requestMatchers("/api/system")
				.permitAll()
				.requestMatchers("/api/system/version")
				.permitAll()
				.requestMatchers("/api/system/local-reset-admin")
				.permitAll();
			List<String> extraPublic = publicEndpointProvider.publicEndpoints();
			if (extraPublic != null && !extraPublic.isEmpty()) {
				registry.requestMatchers(extraPublic.toArray(String[]::new)).permitAll();
			}
			registry.requestMatchers("/captcha/get", "/captcha/check")
				.permitAll()
				.requestMatchers("/api/**")
				.authenticated()
				.anyRequest()
				.permitAll();
		});
		http.addFilterBefore(jwtTokenFilter, UsernamePasswordAuthenticationFilter.class);
		http.addFilterAfter(accessLogFilter, JwtTokenFilter.class);
		http.addFilterAfter(rateLimitFilter, UsernamePasswordAuthenticationFilter.class);
		return http.build();
	}

	@Bean
	public CorsFilter corsFilter() {
		UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
		List<String> patterns = cors.getAllowedOriginPatterns().stream()
				.filter(org.springframework.util.StringUtils::hasText).map(String::trim).toList();
		if (patterns.isEmpty()) {
			return new CorsFilter(source);
		}
		List<String> explicitPatterns = patterns.stream().filter(p -> !"*".equals(p)).toList();
		CorsConfiguration config = new CorsConfiguration();
		if (explicitPatterns.isEmpty()) {
			config.setAllowCredentials(false);
			config.setAllowedOriginPatterns(patterns);
		}
		else {
			config.setAllowCredentials(true);
			config.setAllowedOriginPatterns(explicitPatterns);
		}
		config.addAllowedHeader("*");
		config.addAllowedMethod("*");
		source.registerCorsConfiguration("/**", config);
		return new CorsFilter(source);
	}

	public String getTrustedProxies() {
		return trustedProxies;
	}

	public void setTrustedProxies(String trustedProxies) {
		this.trustedProxies = trustedProxies;
		IPUtils.configureTrustedProxies(trustedProxies);
	}

	public UrlTokenAuthentication getUrlTokenAuthentication() {
		return urlTokenAuthentication;
	}

	public Cors getCors() {
		return cors;
	}

	public static class UrlTokenAuthentication {

		private boolean enabled = false;

		public boolean isEnabled() {
			return this.enabled;
		}

		public void setEnabled(boolean enabled) {
			this.enabled = enabled;
		}

	}

	public static class Cors {

		private List<String> allowedOriginPatterns = new ArrayList<>();

		public List<String> getAllowedOriginPatterns() {
			return allowedOriginPatterns;
		}

		public void setAllowedOriginPatterns(List<String> allowedOriginPatterns) {
			this.allowedOriginPatterns = allowedOriginPatterns == null ? new ArrayList<>() : allowedOriginPatterns;
		}

	}

}
