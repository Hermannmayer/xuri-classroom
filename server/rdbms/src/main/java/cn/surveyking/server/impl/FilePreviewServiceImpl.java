package cn.surveyking.server.impl;

import cn.surveyking.server.core.constant.ErrorCode;
import cn.surveyking.server.core.exception.ErrorCodeException;
import cn.surveyking.server.domain.dto.PreviewView;
import cn.surveyking.server.domain.model.File;
import cn.surveyking.server.mapper.FileMapper;
import cn.surveyking.server.preview.PreviewProperties;
import cn.surveyking.server.preview.PreviewService;
import cn.surveyking.server.storage.StorageProperties;
import cn.surveyking.server.storage.StorageService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.apache.commons.lang3.StringUtils;
import org.springframework.http.MediaType;
import org.springframework.http.MediaTypeFactory;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;

import java.io.IOException;
import java.io.InputStream;
import java.util.Locale;
import java.util.Set;

/** 预览的实现：按扩展名决定每类文件怎么给前端看，表格交给 OfficeHtmlRenderer、幻灯片交给 SlideHtmlRenderer 服务端渲染 */
@Service
@RequiredArgsConstructor
@Slf4j
public class FilePreviewServiceImpl implements PreviewService {

	private static final String MODE_INLINE = "inline";

	private static final String MODE_HTML = "html";

	private static final String MODE_CLIENT = "client";

	private static final String MODE_DOWNLOAD = "download";

	private static final String DOCX_EXTENSION = "docx";

	private static final String SLIDE_EXTENSION = "pptx";

	private static final Set<String> IMAGE_EXTENSIONS = Set.of("jpg", "jpeg", "png", "gif", "bmp", "webp");

	private static final Set<String> INLINE_EXTENSIONS = Set.of("pdf", "txt", "log", "md", "mp3", "wav", "aac",
			"ogg", "mp4", "webm", "m4a");

	private static final Set<String> SHEET_EXTENSIONS = Set.of("xlsx", "xls", "csv");

	private final FileMapper fileMapper;

	private final FilePermissionEvaluator filePermissionEvaluator;

	private final OfficeHtmlRenderer officeHtmlRenderer;

	private final SlideHtmlRenderer slideHtmlRenderer;

	private final PreviewProperties previewProperties;

	private final StorageService storageService;

	private final StorageProperties storageProperties;

	/** 预览是内置能力，不依赖 sidecar；启用与否只看实现自身 */
	@Override
	public boolean isEnabled() {
		return true;
	}

	@Override
	public PreviewView describe(String fileId) {
		File file = requireReadable(fileId);
		String extension = extensionOf(file.getOriginalName());
		PreviewView view = new PreviewView();
		view.setEnabled(true);
		view.setName(file.getOriginalName());
		view.setFileSize(file.getFileSize());
		view.setMimeType(mimeTypeOf(file));
		if (IMAGE_EXTENSIONS.contains(extension)) {
			return withMode(view, MODE_INLINE, inlineUrl(fileId));
		}
		if (isOversized(file)) {
			return withMode(view, MODE_DOWNLOAD, downloadUrl(fileId));
		}
		if (INLINE_EXTENSIONS.contains(extension)) {
			return withMode(view, MODE_INLINE, inlineUrl(fileId));
		}
		if (SHEET_EXTENSIONS.contains(extension) || SLIDE_EXTENSION.equals(extension)) {
			return withMode(view, MODE_HTML, htmlUrl(fileId));
		}
		if (DOCX_EXTENSION.equals(extension)) {
			return withMode(view, MODE_CLIENT, downloadUrl(fileId));
		}
		return withMode(view, MODE_DOWNLOAD, downloadUrl(fileId));
	}

	@Override
	public String renderHtml(String fileId) {
		File file = requireReadable(fileId);
		String extension = extensionOf(file.getOriginalName());
		if (!SHEET_EXTENSIONS.contains(extension) && !SLIDE_EXTENSION.equals(extension)) {
			return null;
		}
		if (isOversized(file)) {
			return officeHtmlRenderer.message(
					"文件超过 " + previewProperties.getMaxFileSizeMb() + " MB，不在线渲染，请下载后查看");
		}
		if (StringUtils.isBlank(file.getFilePath())) {
			throw new ErrorCodeException(ErrorCode.FileNotExists);
		}
		try (InputStream stream = storageService.downloadAsStream(platformOf(file), file.getFilePath())) {
			if (SLIDE_EXTENSION.equals(extension)) {
				return slideHtmlRenderer.renderHtml(file.getOriginalName(), stream, slideBaseUrl(fileId));
			}
			return officeHtmlRenderer.render(extension, stream);
		}
		catch (IOException e) {
			log.warn("预览渲染失败 fileId={}", fileId, e);
			return officeHtmlRenderer.message("文件解析失败，请下载后查看");
		}
	}

	/** 取幻灯片第 index 页（从 1 开始）的 png；不是 pptx、页码越界或渲染失败返回 null */
	public byte[] renderSlide(String fileId, int index) {
		File file = requireReadable(fileId);
		if (!SLIDE_EXTENSION.equals(extensionOf(file.getOriginalName())) || isOversized(file)) {
			return null;
		}
		if (StringUtils.isBlank(file.getFilePath())) {
			return null;
		}
		try (InputStream stream = storageService.downloadAsStream(platformOf(file), file.getFilePath())) {
			return slideHtmlRenderer.renderSlide(stream, index);
		}
		catch (IOException | RuntimeException e) {
			log.warn("幻灯片预览渲染失败 fileId={} index={}", fileId, index, e);
			return null;
		}
	}

	/** 取文件并统一走 canRead 求值：不存在抛 4040，无权限抛 403 */
	private File requireReadable(String fileId) {
		if (StringUtils.isBlank(fileId)) {
			throw new ErrorCodeException(ErrorCode.FileNotExists);
		}
		File file = fileMapper.selectById(fileId);
		if (file == null) {
			log.error("未找到对应的文件 {}", fileId);
			throw new ErrorCodeException(ErrorCode.FileNotExists);
		}
		if (!filePermissionEvaluator.canRead(file)) {
			throw new AccessDeniedException("无权限访问该文件");
		}
		return file;
	}

	private PreviewView withMode(PreviewView view, String mode, String url) {
		view.setMode(mode);
		view.setUrl(url);
		return view;
	}

	private boolean isOversized(File file) {
		long limitMb = previewProperties.getMaxFileSizeMb();
		Long fileSize = file.getFileSize();
		return limitMb > 0 && fileSize != null && fileSize > limitMb * 1024L * 1024L;
	}

	private String mimeTypeOf(File file) {
		String detected = MediaTypeFactory.getMediaType(file.getOriginalName()).map(MediaType::toString).orElse(null);
		return StringUtils.isNotBlank(detected) ? detected : file.getMimeType();
	}

	private String platformOf(File file) {
		return StringUtils.isNotBlank(file.getStoragePlatform()) ? file.getStoragePlatform()
				: storageProperties.getDefaultPlatform();
	}

	private String extensionOf(String fileName) {
		if (StringUtils.isBlank(fileName)) {
			return "";
		}
		return StringUtils.substringAfterLast(fileName, ".").toLowerCase(Locale.ROOT);
	}

	private String inlineUrl(String fileId) {
		return "/api/file?id=" + fileId + "&dispositionType=inline";
	}

	private String htmlUrl(String fileId) {
		return "/api/file/preview/" + fileId + "/html";
	}

	private String slideBaseUrl(String fileId) {
		return "/api/file/preview/" + fileId + "/slide/";
	}

	private String downloadUrl(String fileId) {
		return "/api/file?id=" + fileId;
	}

}
