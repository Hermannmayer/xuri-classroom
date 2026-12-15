package cn.surveyking.server.ai.spi;

import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/** 默认 AI 扩展点装配配置。 */
@Configuration
public class DefaultAiSpiConfiguration {

	@Bean
	@ConditionalOnMissingBean(AiInvocationInterceptor.class)
	public AiInvocationInterceptor defaultAiInvocationInterceptor() {
		return new AiInvocationInterceptor() {
		};
	}

}
