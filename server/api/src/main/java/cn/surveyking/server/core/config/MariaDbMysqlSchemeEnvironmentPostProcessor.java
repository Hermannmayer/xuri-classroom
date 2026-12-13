// 启动前自动为 jdbc:mysql:// 数据源 URL 补充 permitMysqlScheme=true，兼容 MariaDB Connector/J。
package cn.surveyking.server.core.config;

import org.springframework.boot.EnvironmentPostProcessor;
import org.springframework.boot.SpringApplication;
import org.springframework.core.env.ConfigurableEnvironment;
import org.springframework.core.env.MapPropertySource;
import org.springframework.util.StringUtils;

import java.util.LinkedHashMap;
import java.util.Map;

/** 在环境初始化阶段补齐 MariaDB 驱动所需的 permitMysqlScheme 参数。 */
public class MariaDbMysqlSchemeEnvironmentPostProcessor implements EnvironmentPostProcessor {

	private static final String PROPERTY_SOURCE_NAME = "xuriMariaDbMysqlSchemeCompat";

	private static final String[] URL_KEYS = { "spring.datasource.url", "SPRING_DATASOURCE_URL" };

	@Override
	public void postProcessEnvironment(ConfigurableEnvironment environment, SpringApplication application) {
		Map<String, Object> overrides = new LinkedHashMap<>();
		for (String key : URL_KEYS) {
			String value = environment.getProperty(key);
			if (needsPermitMysqlScheme(value)) {
				overrides.put(key, appendPermitMysqlScheme(value));
			}
		}
		if (!overrides.isEmpty()) {
			environment.getPropertySources().addFirst(new MapPropertySource(PROPERTY_SOURCE_NAME, overrides));
		}
	}

	private static boolean needsPermitMysqlScheme(String url) {
		if (!StringUtils.hasText(url)) {
			return false;
		}
		return url.startsWith("jdbc:mysql://") && !url.contains("permitMysqlScheme");
	}

	private static String appendPermitMysqlScheme(String url) {
		return url.contains("?") ? url + "&permitMysqlScheme=true" : url + "?permitMysqlScheme=true";
	}

}
