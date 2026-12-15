// 注册开源版默认的 5 个核心 SPI 实现 Bean，允许外部扩展通过自定义 Bean 覆盖。
package cn.surveyking.server.core.extension.spi;

import cn.surveyking.server.domain.dto.SurveySchema;
import cn.surveyking.server.domain.dto.SystemInfoRequest;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import java.util.Collections;
import java.util.List;

/** 默认扩展点装配配置。 */
@Configuration
public class DefaultExtensionSpiConfiguration {

	@Bean
	@ConditionalOnMissingBean(SystemCapabilityProvider.class)
	public SystemCapabilityProvider defaultSystemCapabilityProvider() {
		return new SystemCapabilityProvider() {
			@Override
			public List<String> enabledFeatures() {
				return Collections.emptyList();
			}

			@Override
			public BrandMeta brandMeta() {
				return BrandMeta.defaultOpenSource();
			}
		};
	}

	@Bean
	@ConditionalOnMissingBean(SystemSettingGuard.class)
	public SystemSettingGuard defaultSystemSettingGuard() {
		return (SystemInfoRequest request) -> {
		};
	}

	@Bean
	@ConditionalOnMissingBean(ProjectSchemaLoader.class)
	public ProjectSchemaLoader defaultProjectSchemaLoader() {
		return new ProjectSchemaLoader() {
			@Override
			public SurveySchema loadPublished(String projectId) {
				return null;
			}

			@Override
			public void evict(String projectId) {
			}
		};
	}

	@Bean
	@ConditionalOnMissingBean(ExportDecoratorSpi.class)
	public ExportDecoratorSpi defaultExportDecoratorSpi() {
		return new ExportDecoratorSpi() {
			@Override
			public ExportFooterSpec footer(ExportContext ctx) {
				return ExportFooterSpec.defaultOpenSource();
			}

			@Override
			public WatermarkSpec watermark(ExportContext ctx) {
				return null;
			}
		};
	}

	@Bean
	@ConditionalOnMissingBean(ExportDataMasker.class)
	public ExportDataMasker defaultExportDataMasker() {
		return (String fieldType, Object value, ExportDataMasker.MaskContext ctx) -> value;
	}

	@Bean
	@ConditionalOnMissingBean(OperationGuard.class)
	public OperationGuard defaultOperationGuard() {
		return new OperationGuard() {
		};
	}

	@Bean
	@ConditionalOnMissingBean(PublicEndpointProvider.class)
	public PublicEndpointProvider defaultPublicEndpointProvider() {
		return new PublicEndpointProvider() {
		};
	}

}
