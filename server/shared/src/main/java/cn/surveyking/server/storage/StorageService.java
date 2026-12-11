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

	/** 返回短期预签名直连下载 URL（支持时返回，否则返回 null） */
	default String presignedDownloadUrl(String platform, String filePath, int expireSeconds) {
		return null;
	}

	/** 按字节范围读取输入流（本地磁盘使用 FileChannel 随机定位；OSS/S3 支持时走 Range 直连） */
	default InputStream downloadRangeAsStream(String platform, String filePath, long start, long length)
			throws IOException {
		InputStream raw = downloadAsStream(platform, filePath);
		long remaining = start;
		byte[] skipBuf = new byte[8192];
		while (remaining > 0) {
			long skipped = raw.skip(remaining);
			if (skipped > 0) {
				remaining -= skipped;
				continue;
			}
			int read = raw.read(skipBuf, 0, (int) Math.min(skipBuf.length, remaining));
			if (read < 0) {
				break;
			}
			remaining -= read;
		}
		return new java.io.FilterInputStream(raw) {
			private long left = length;

			@Override
			public int read() throws IOException {
				if (left <= 0) {
					return -1;
				}
				int b = super.read();
				if (b >= 0) {
					left--;
				}
				return b;
			}

			@Override
			public int read(byte[] b, int off, int len) throws IOException {
				if (left <= 0) {
					return -1;
				}
				int n = super.read(b, off, (int) Math.min(len, left));
				if (n > 0) {
					left -= n;
				}
				return n;
			}
		};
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
