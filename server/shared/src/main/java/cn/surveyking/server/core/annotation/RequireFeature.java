// 商业化模块特性开关注解：标注在 Controller 类或方法上，由 FeatureFlagAspect 统一拦截校验。
package cn.surveyking.server.core.annotation;

import java.lang.annotation.Documented;
import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

@Target({ ElementType.TYPE, ElementType.METHOD })
@Retention(RetentionPolicy.RUNTIME)
@Documented
public @interface RequireFeature {

	String value();

}
