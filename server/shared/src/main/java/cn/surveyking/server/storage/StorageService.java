package cn.surveyking.server.storage;

import java.io.IOException;
import java.io.InputStream;
import java.util.List;

/** 存储抽象：所有方法都带平台维度，无平台参数的旧签名默认落到默认平台，既有调用方不用改 */
public interface StorageService {

	default void init() {
	}

	/** 默认平台标识，与 t_file.storage_platform 的取值对齐 */
	String defaultPlatform();

	void uploadFile(String platform, InputStream file, String path);

	default void uploadFile(InputStream file, String path) {
		uploadFile(defaultPlatform(), file, path);
	}

	InputStream downloadAsStream(String platform, String filePath);

	default InputStream downloadAsStream(String filePath) {
		return downloadAsStream(defaultPlatform(), filePath);
	}

	void deleteFile(String platform, String filePath);

	default void deleteFile(String filePath) {
		deleteFile(defaultPlatform(), filePath);
	}

	String getThumbImageFilePath(String platform, String filePath);

	default String getThumbImageFilePath(String filePath) {
		return getThumbImageFilePath(defaultPlatform(), filePath);
	}

	InputStream generateThumbImage(InputStream inputStream) throws IOException;

	/** 该平台能否列举对象；不能列举时存量纳管只能跳过这个平台 */
	default boolean supportsListing(String platform) {
		return false;
	}

	/** 按 marker 分页列举对象；prefix 为空表示整个平台。不支持列举的实现抛 UnsupportedOperationException */
	default List<StorageObject> listObjects(String platform, String prefix, String marker, int size) {
		throw new UnsupportedOperationException("当前存储实现不支持列举平台 " + platform);
	}

	/** 同平台内移动对象；不支持时返回 false，由调用方回退成"复制 + 删除" */
	default boolean move(String platform, String fromPath, String toPath) {
		return false;
	}

}
