// @RequireFeature Spring MVC 拦截器：基于 HandlerInterceptor 在控制器方法执行前校验对应商业化模块开关。
package cn.surveyking.server.core.aop;

import cn.surveyking.server.core.annotation.RequireFeature;
import cn.surveyking.server.core.constant.ErrorCode;
import cn.surveyking.server.core.exception.ErrorCodeException;
import cn.surveyking.server.service.FeatureFlagService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.context.MessageSource;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.i18n.LocaleContextHolder;
import org.springframework.core.annotation.AnnotationUtils;
import org.springframework.web.method.HandlerMethod;
import org.springframework.web.servlet.HandlerInterceptor;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

@Configuration
@RequiredArgsConstructor
public class FeatureFlagInterceptor implements HandlerInterceptor, WebMvcConfigurer {

	private final FeatureFlagService featureFlagService;

	private final MessageSource messageSource;

	@org.springframework.beans.factory.annotation.Value("${api.prefix:/api}")
	private String apiPrefix;

	@Override
	public void addInterceptors(InterceptorRegistry registry) {
		String prefix = apiPrefix.endsWith("/") ? apiPrefix.substring(0, apiPrefix.length() - 1) : apiPrefix;
		registry.addInterceptor(this).addPathPatterns(prefix + "/**");
	}

	@Override
	public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) {
		if (!(handler instanceof HandlerMethod handlerMethod)) {
			return true;
		}
		RequireFeature methodAnn = handlerMethod.getMethodAnnotation(RequireFeature.class);
		RequireFeature typeAnn = AnnotationUtils.findAnnotation(handlerMethod.getBeanType(), RequireFeature.class);
		RequireFeature target = methodAnn != null ? methodAnn : typeAnn;
		if (target != null && !featureFlagService.isEnabled(target.value())) {
			String msg = messageSource.getMessage(
					"feature.disabled",
					new Object[] { target.value() },
					"该功能模块未启用：" + target.value(),
					LocaleContextHolder.getLocale());
			throw new ErrorCodeException(ErrorCode.PermVerifyFailed, msg);
		}
		return true;
	}

}
