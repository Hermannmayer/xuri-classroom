package cn.surveyking.server.storage;

import cn.surveyking.server.core.constant.ErrorCode;
import cn.surveyking.server.core.exception.ErrorCodeException;
import org.dromara.x.file.storage.core.FileInfo;
import org.dromara.x.file.storage.core.FileStorageService;
import org.dromara.x.file.storage.core.get.ListFilesPretreatment;
import org.dromara.x.file.storage.core.get.ListFilesResult;
import org.dromara.x.file.storage.core.get.ListFilesSupportInfo;
import org.dromara.x.file.storage.core.get.RemoteFileInfo;

import java.io.FilterInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;

/** 本文件用 x-file-storage 实现平台化存储：path 视为存储根下的相对 key，负责分隔符归一化与越界拦截 */
public class XFileStorageAdapter extends AbstractStorageService {

	private final FileStorageService fileStorageService;

	public XFileStorageAdapter(StorageProperties storageConfig, FileStorageService fileStorageService) {
		super(storageConfig);
		this.fileStorageService = fileStorageService;
	}

	@Override
	public void uploadFile(String platform, InputStream file, String path) {
		String resolvedPlatform = resolvePlatform(platform);
		String key = normalizeKey(path);
		FileInfo info = fileStorageService.of(file).setPlatform(resolvedPlatform).setPath(parentPath(key))
				.setOriginalFilename(fileName(key)).setSaveFilename(fileName(key)).upload();
		if (info == null) {
			throw new ErrorCodeException(ErrorCode.FileUploadError);
		}
	}

	@Override
	public InputStream downloadAsStream(String platform, String filePath) {
		FileInfo fileInfo = toFileInfo(platform, filePath);
		Path tempFile = null;
		try {
			tempFile = Files.createTempFile("xuri-dl-", ".tmp");
			fileStorageService.download(fileInfo).file(tempFile.toFile());
			final Path toDelete = tempFile;
			return new FilterInputStream(Files.newInputStream(toDelete)) {
				@Override
				public void close() throws IOException {
					try {
						super.close();
					}
					finally {
						Files.deleteIfExists(toDelete);
					}
				}
			};
		}
		catch (RuntimeException | IOException e) {
			if (tempFile != null) {
				try {
					Files.deleteIfExists(tempFile);
				}
				catch (IOException ignored) {
				}
			}
			throw new ErrorCodeException(ErrorCode.FileNotExists, ErrorCode.FileNotExists.message, e);
		}
	}

	@Override
	public String presignedDownloadUrl(String platform, String filePath, int expireSeconds) {
		String resolvedPlatform = resolvePlatform(platform);
		if (!fileStorageService.isSupportPresignedUrl(resolvedPlatform)) {
			return null;
		}
		FileInfo fileInfo = toFileInfo(resolvedPlatform, filePath);
		java.util.Date expiration = new java.util.Date(System.currentTimeMillis() + Math.max(30, expireSeconds) * 1000L);
		return fileStorageService.generatePresignedUrl(fileInfo, expiration);
	}

	@Override
	public InputStream downloadRangeAsStream(String platform, String filePath, long start, long length)
			throws IOException {
		String url = presignedDownloadUrl(platform, filePath, 300);
		if (url != null) {
			java.net.HttpURLConnection conn = (java.net.HttpURLConnection) java.net.URI.create(url).toURL()
					.openConnection();
			conn.setConnectTimeout(5000);
			conn.setReadTimeout(15000);
			long end = start + Math.max(0, length - 1);
			conn.setRequestProperty("Range", "bytes=" + start + "-" + end);
			int status = conn.getResponseCode();
			if (status == 206 || status == 200) {
				return new FilterInputStream(conn.getInputStream()) {
					@Override
					public void close() throws IOException {
						try {
							super.close();
						}
						finally {
							conn.disconnect();
						}
					}
				};
			}
			conn.disconnect();
		}
		return super.downloadRangeAsStream(platform, filePath, start, length);
	}

	@Override
	public void deleteFile(String platform, String filePath) {
		if (filePath == null) {
			return;
		}
		FileInfo fileInfo = toFileInfo(platform, filePath);
		try {
			fileStorageService.delete(fileInfo);
		}
		catch (RuntimeException e) {
			throw new ErrorCodeException(ErrorCode.FileUploadError, ErrorCode.FileUploadError.message, e);
		}
	}

	@Override
	public boolean supportsListing(String platform) {
		String resolvedPlatform = resolvePlatform(platform);
		ListFilesSupportInfo supportInfo = fileStorageService.isSupportListFiles(resolvedPlatform);
		return supportInfo != null && Boolean.TRUE.equals(supportInfo.getIsSupport());
	}

	@Override
	public List<StorageObject> listObjects(String platform, String prefix, String marker, int size) {
		if (!supportsListing(platform)) {
			throw new UnsupportedOperationException("当前存储平台不支持列举: " + platform);
		}
		String resolvedPlatform = resolvePlatform(platform);
		ListFilesResult result = new ListFilesPretreatment().setFileStorageService(fileStorageService)
				.setPlatform(resolvedPlatform).setPath(listPath(prefix)).setMarker(marker)
				.setMaxFiles(size > 0 ? size : Integer.MAX_VALUE).listFiles();
		List<StorageObject> objects = new ArrayList<>();
		for (RemoteFileInfo file : result.getFileList()) {
			StorageObject object = new StorageObject();
			object.setKey(objectKey(file));
			if (file.getSize() != null) {
				object.setSize(file.getSize());
			}
			object.setLastModified(file.getLastModified());
			object.setEtag(file.getETag());
			objects.add(object);
		}
		return objects;
	}

	@Override
	public boolean move(String platform, String fromPath, String toPath) {
		String resolvedPlatform = resolvePlatform(platform);
		if (!fileStorageService.isSupportSameMove(resolvedPlatform)) {
			return false;
		}
		FileInfo source = toFileInfo(resolvedPlatform, fromPath);
		String targetKey = normalizeKey(toPath);
		fileStorageService.move(source).setPlatform(resolvedPlatform).setPath(parentPath(targetKey))
				.setFilename(fileName(targetKey)).move();
		return true;
	}

	@Override
	protected boolean supportsPlatform(String platform) {
		String resolvedPlatform = platform == null || platform.isBlank() ? defaultPlatform() : platform;
		return resolvedPlatform != null && !resolvedPlatform.isBlank()
				&& fileStorageService.getFileStorage(resolvedPlatform) != null;
	}

	/** 平台为空换成默认平台，并确认该平台已在 x-file-storage 配置里注册 */
	private String resolvePlatform(String platform) {
		assertPlatform(platform);
		return platform == null || platform.isBlank() ? defaultPlatform() : platform;
	}

	private FileInfo toFileInfo(String platform, String filePath) {
		String resolvedPlatform = resolvePlatform(platform);
		String key = normalizeKey(filePath);
		return new FileInfo().setPlatform(resolvedPlatform).setPath(parentPath(key)).setFilename(fileName(key));
	}

	/** 归一化成 "/" 分隔的相对 key：拒绝空路径、绝对路径和 ".." 段，拼到存储根后不会越界 */
	String normalizeKey(String path) {
		if (path == null || path.isBlank()) {
			throw new IllegalArgumentException("文件路径不能为空");
		}
		String candidate = path.trim().replace('\\', '/');
		if (candidate.startsWith("/") || (candidate.length() > 1 && candidate.charAt(1) == ':')) {
			throw new IllegalArgumentException("不允许使用绝对路径: " + path);
		}
		List<String> segments = new ArrayList<>();
		for (String segment : candidate.split("/")) {
			if (segment.isEmpty() || ".".equals(segment)) {
				continue;
			}
			if (isParentSegment(segment)) {
				throw new IllegalArgumentException("文件路径不能包含 .. 段: " + path);
			}
			segments.add(segment);
		}
		if (segments.isEmpty()) {
			throw new IllegalArgumentException("文件路径不能为空: " + path);
		}
		return String.join("/", segments);
	}

	/** Windows 会吞掉路径段末尾的空格和点，".. " 之类的段会被还原成 ".."，这里一并拦掉 */
	private boolean isParentSegment(String segment) {
		String trimmed = segment.stripTrailing();
		return trimmed.length() >= 2
				&& trimmed.chars().allMatch(c -> c == '.' || c == ' ')
				&& trimmed.chars().filter(c -> c == '.').count() >= 2;
	}

	private String listPath(String prefix) {
		if (prefix == null || prefix.isBlank()) {
			return "";
		}
		return normalizeKey(prefix) + "/";
	}

	private String objectKey(RemoteFileInfo file) {
		String path = file.getPath() == null ? "" : file.getPath();
		String key = path + file.getFilename();
		while (key.startsWith("/")) {
			key = key.substring(1);
		}
		return key;
	}

	private String parentPath(String key) {
		int index = key.lastIndexOf('/');
		return index < 0 ? "" : key.substring(0, index + 1);
	}

	private String fileName(String key) {
		return key.substring(key.lastIndexOf('/') + 1);
	}

}
