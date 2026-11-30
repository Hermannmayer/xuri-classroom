package cn.surveyking.server.storage;

import org.dromara.x.file.storage.core.FileStorageService;
import org.dromara.x.file.storage.spring.EnableFileStorage;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.boot.context.properties.ConfigurationPropertiesScan;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import java.io.IOException;





@Configuration
@ConfigurationPropertiesScan("cn.surveyking.server.storage")
public class StorageAutoConfiguration {

	@Bean
	@ConditionalOnProperty(prefix = "file-storage.local", name = "root-path")
	@ConditionalOnProperty(prefix = "file-storage", name = "provider", havingValue = "local", matchIfMissing = true)
	@ConditionalOnMissingBean
	public StorageService storageService(StorageProperties properties) throws IOException {
		return new LocalStorageService(properties);
	}

	@Bean
	@ConditionalOnProperty(prefix = "file-storage", name = "provider", havingValue = "xfile")
	@ConditionalOnMissingBean
	public StorageService xFileStorageService(StorageProperties properties, FileStorageService fileStorageService) {
		return new XFileStorageAdapter(properties, fileStorageService);
	}

	@Configuration
	@EnableFileStorage
	@ConditionalOnProperty(prefix = "file-storage", name = "provider", havingValue = "xfile")
	static class XFileStorageConfiguration {
	}

}
