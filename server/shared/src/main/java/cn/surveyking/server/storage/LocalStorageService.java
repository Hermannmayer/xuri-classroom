package cn.surveyking.server.storage;

import cn.surveyking.server.core.constant.ErrorCode;
import cn.surveyking.server.core.exception.ErrorCodeException;

import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.net.UnknownHostException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.Date;
import java.util.List;
import java.util.stream.Stream;





public class LocalStorageService extends AbstractStorageService {

	private Path rootLocation;

	public LocalStorageService(StorageProperties configuration) {
		super(configuration);
	}

	@Override
	public void init() {
		try {
			this.rootLocation = Paths.get(getStorageConfig().getLocal().getRootPath()).toAbsolutePath().normalize();
			Files.createDirectories(rootLocation);
		}
		catch (UnknownHostException e) {
			e.printStackTrace();
		}
		catch (IOException e) {
			e.printStackTrace();
		}
	}

	@Override
	public void uploadFile(String platform, InputStream file, String path) {
		assertPlatform(platform);
		Path destinationFile = resolvePath(path);

		try (InputStream inputStream = file) {
			Files.createDirectories(destinationFile.getParent());
			Files.copy(inputStream, destinationFile);
		}
		catch (IOException e) {
			e.printStackTrace();
			throw new ErrorCodeException(ErrorCode.FileUploadError);
		}
	}

	private Path resolvePath(String path) {
		Path normalizedPath = Paths.get(path).normalize();
		if (normalizedPath.isAbsolute() || normalizedPath.startsWith("..")) {
			throw new ErrorCodeException(ErrorCode.FileUploadError);
		}
		Path destinationPath = this.rootLocation.resolve(normalizedPath).toAbsolutePath().normalize();


		if (!destinationPath.startsWith(this.rootLocation)) {
			throw new ErrorCodeException(ErrorCode.FileUploadError);
		}

		return destinationPath;
	}

	@Override
	public InputStream downloadAsStream(String platform, String filePath) {
		assertPlatform(platform);
		try {
			return Files.newInputStream(resolvePath(filePath));
		}
		catch (IOException e) {
			throw new ErrorCodeException(ErrorCode.FileNotExists);
		}
	}

	@Override
	public boolean supportsListing(String platform) {
		return supportsPlatform(platform);
	}

	@Override
	public List<StorageObject> listObjects(String platform, String prefix, String marker, int size) {
		assertPlatform(platform);
		String normalizedPrefix = normalizePrefix(prefix);
		int limit = Math.max(1, size);
		try (Stream<Path> walk = Files.walk(this.rootLocation)) {
			List<StorageObject> matched = walk.filter(Files::isRegularFile).map(this::toObject)
					.filter(object -> object != null)
					.filter(object -> normalizedPrefix == null || object.getKey().startsWith(normalizedPrefix))
					.filter(object -> marker == null || object.getKey().compareTo(marker) > 0)
					.sorted(Comparator.comparing(StorageObject::getKey)).limit(limit).toList();
			return new ArrayList<>(matched);
		}
		catch (IOException e) {
			throw new IllegalStateException("列举本地存储失败", e);
		}
	}

	private StorageObject toObject(Path path) {
		try {
			StorageObject object = new StorageObject();
			object.setKey(this.rootLocation.relativize(path).toString().replace(File.separatorChar, '/'));
			object.setSize(Files.size(path));
			object.setLastModified(new Date(Files.getLastModifiedTime(path).toMillis()));
			return object;
		}
		catch (IOException e) {
			return null;
		}
	}

	private String normalizePrefix(String prefix) {
		if (prefix == null || prefix.isBlank()) {
			return null;
		}
		String value = prefix.replace('\\', '/').trim();
		while (value.startsWith("/")) {
			value = value.substring(1);
		}
		return value.isEmpty() ? null : value;
	}

	@Override
	public void deleteFile(String platform, String filePath) {
		if (filePath == null) {
			return;
		}
		assertPlatform(platform);
		try {
			Files.deleteIfExists(resolvePath(filePath));
		}
		catch (IOException e) {
			throw new ErrorCodeException(ErrorCode.FileUploadError);
		}
	}

}
