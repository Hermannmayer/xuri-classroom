package cn.surveyking.server.storage;

import lombok.Data;
import net.coobird.thumbnailator.Thumbnails;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;





@Data
public abstract class AbstractStorageService implements StorageService {

	protected StorageProperties storageConfig;

	private int thumbImageWidth;

	private int thumbImageHeight;

	public AbstractStorageService(StorageProperties storageConfig) {
		this.storageConfig = storageConfig;
		this.thumbImageWidth = storageConfig.getThumbImage().getWidth();
		this.thumbImageHeight = storageConfig.getThumbImage().getHeight();
		this.init();
	}

	protected String getThumbPrefixName() {
		StringBuilder buffer = new StringBuilder();
		return buffer.append("_").append(thumbImageWidth).append("x").append(thumbImageHeight).toString();
	}

	@Override
	public String defaultPlatform() {
		return storageConfig.getDefaultPlatform();
	}

	@Override
	public String getThumbImageFilePath(String platform, String filePath) {
		assertPlatform(platform);
		StringBuilder buff = new StringBuilder(filePath);
		int index = buff.lastIndexOf(".");
		buff.insert(index, getThumbPrefixName());
		return buff.toString();
	}

	/** 平台为空按默认平台处理，子类可覆写以支持自己注册的平台 */
	protected boolean supportsPlatform(String platform) {
		return platform == null || platform.isBlank() || platform.equals(defaultPlatform());
	}

	/** 平台未配置时抛出，避免把文件读写到别的平台 */
	protected void assertPlatform(String platform) {
		if (!supportsPlatform(platform)) {
			throw new IllegalArgumentException("未配置的存储平台: " + platform);
		}
	}

	@Override
	public ByteArrayInputStream generateThumbImage(InputStream inputStream) throws IOException {

		ByteArrayOutputStream out = new ByteArrayOutputStream();
		Thumbnails.of(inputStream).size(thumbImageWidth, thumbImageHeight).toOutputStream(out);
		return new ByteArrayInputStream(out.toByteArray());
	}

}
