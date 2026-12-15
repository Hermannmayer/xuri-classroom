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
import org.apache.poi.hwpf.extractor.WordExtractor;
import org.springframework.http.MediaType;
import org.springframework.http.MediaTypeFactory;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.web.util.HtmlUtils;

import java.io.IOException;
import java.io.InputStream;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.Semaphore;

/** 预览的实现：按扩展名决定每类文件怎么给前端看，表格交给 OfficeHtmlRenderer、幻灯片交给 SlideHtmlRenderer 服务端渲染，旧版 .doc 走 WordExtractor 文本降级 */
@Service
@RequiredArgsConstructor
@Slf4j
public class FilePreviewServiceImpl implements PreviewService {

	private static final String MODE_INLINE = "inline";

	private static final String MODE_HTML = "html";

	private static final String MODE_CLIENT = "client";

	private static final String MODE_DOWNLOAD = "download";

	private static final String DOCX_EXTENSION = "docx";

	private static final String DOC_EXTENSION = "doc";

	private static final Set<String> SLIDE_EXTENSIONS = Set.of("pptx", "ppt");

	private static final Set<String> IMAGE_EXTENSIONS = Set.of("jpg", "jpeg", "png", "gif", "bmp", "webp", "ico",
			"svg");

	private static final Set<String> INLINE_EXTENSIONS = Set.of("pdf", "txt", "log", "md", "mp3", "wav", "aac",
			"ogg", "mp4", "webm", "m4a");

	private static final Set<String> SHEET_EXTENSIONS = Set.of("xlsx", "xls", "csv");

	private static final int MAX_LEGACY_WORD_LINES = 2000;

	private static final int SLIDE_PREFETCH_BATCH = 8;

	private static final int MAX_CACHED_SLIDES = 120;

	private static final int SLIDE_LOCK_STRIPES = 16;

	private static final Map<String, byte[]> SLIDE_CACHE = Collections
			.synchronizedMap(new LinkedHashMap<String, byte[]>(128, 0.75f, true) {
				@Override
				protected boolean removeEldestEntry(Map.Entry<String, byte[]> eldest) {
					return size() > MAX_CACHED_SLIDES;
				}
			});

	private static final Object[] SLIDE_LOCKS = createSlideLocks();

	private static final Semaphore SLIDE_PARSE_SEMAPHORE = new Semaphore(2);

	private static Object[] createSlideLocks() {
		Object[] locks = new Object[SLIDE_LOCK_STRIPES];
		for (int i = 0; i < locks.length; i++) {
			locks[i] = new Object();
		}
		return locks;
	}

	private static final String LEGACY_WORD_PAGE_STYLE = "body{margin:0;padding:12px 16px;background:#fff;"
			+ "font:14px/1.7 -apple-system,'Segoe UI',sans-serif;color:#1f2328}"
			+ "pre{margin:0;white-space:pre-wrap;overflow-wrap:anywhere;font:inherit}"
			+ ".note{margin:0 0 10px;color:#57606a;font-size:12px}";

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
		if (SHEET_EXTENSIONS.contains(extension) || SLIDE_EXTENSIONS.contains(extension)
				|| DOC_EXTENSION.equals(extension)) {
			return withMode(view, MODE_HTML, htmlUrl(fileId));
		}
		if (DOCX_EXTENSION.equals(extension)) {
			return withMode(view, MODE_CLIENT, downloadUrl(fileId));
		}
		return withMode(view, MODE_DOWNLOAD, downloadUrl(fileId));
	}

	@Override
	public String renderHtml(String fileId) {
		return renderHtmlInternal(fileId, slideBaseUrl(fileId), requireReadable(fileId));
	}

	/** 公开渲染：调用方已校验过公开可读，这里不再走登录态判定，幻灯片地址也换成公开前缀 */
	public String renderHtmlPublic(String fileId, String slideBaseUrl) {
		return renderHtmlInternal(fileId, slideBaseUrl, requireFile(fileId));
	}

	private String renderHtmlInternal(String fileId, String slideBaseUrl, File file) {
		String extension = extensionOf(file.getOriginalName());
		if (!SHEET_EXTENSIONS.contains(extension) && !SLIDE_EXTENSIONS.contains(extension)
				&& !DOC_EXTENSION.equals(extension)) {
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
			if (SLIDE_EXTENSIONS.contains(extension)) {
				return slideHtmlRenderer.renderHtml(file.getOriginalName(), stream, slideBaseUrl);
			}
			if (DOC_EXTENSION.equals(extension)) {
				return renderLegacyWord(stream);
			}
			return officeHtmlRenderer.render(extension, stream);
		}
		catch (IOException e) {
			log.warn("预览渲染失败 fileId={}", fileId, e);
			return officeHtmlRenderer.message("文件解析失败，请下载后查看");
		}
	}

	/** 取幻灯片第 index 页（从 1 开始）的 png；不是 ppt/pptx、页码越界或渲染失败返回 null */
	public byte[] renderSlide(String fileId, int index) {
		return renderSlideInternal(fileId, index, requireReadable(fileId));
	}

	/** 公开取图：调用方已校验公开可读 */
	public byte[] renderSlidePublic(String fileId, int index) {
		return renderSlideInternal(fileId, index, requireFile(fileId));
	}

	private byte[] renderSlideInternal(String fileId, int index, File file) {
		if (index < 1 || !SLIDE_EXTENSIONS.contains(extensionOf(file.getOriginalName())) || isOversized(file)) {
			return null;
		}
		if (StringUtils.isBlank(file.getFilePath())) {
			return null;
		}
		String cachePrefix = fileId + ":" + file.getFilePath() + ":";
		byte[] cached = SLIDE_CACHE.get(cachePrefix + index);
		if (cached != null) {
			return cached;
		}
		Object lock = SLIDE_LOCKS[Math.floorMod(fileId.hashCode(), SLIDE_LOCKS.length)];
		synchronized (lock) {
			cached = SLIDE_CACHE.get(cachePrefix + index);
			if (cached != null) {
				return cached;
			}
			boolean acquired = false;
			try {
				SLIDE_PARSE_SEMAPHORE.acquire();
				acquired = true;
				try (InputStream stream = storageService.downloadAsStream(platformOf(file), file.getFilePath())) {
					Map<Integer, byte[]> batch = slideHtmlRenderer.renderSlideRange(stream, index,
							SLIDE_PREFETCH_BATCH);
					for (Map.Entry<Integer, byte[]> entry : batch.entrySet()) {
						if (entry.getValue() != null) {
							SLIDE_CACHE.put(cachePrefix + entry.getKey(), entry.getValue());
						}
					}
					return batch.get(index);
				}
			}
			catch (InterruptedException e) {
				Thread.currentThread().interrupt();
				log.warn("幻灯片预览渲染被中断 fileId={} index={}", fileId, index);
				return null;
			}
			catch (IOException | RuntimeException e) {
				log.warn("幻灯片预览渲染失败 fileId={} index={}", fileId, index, e);
				return null;
			}
			finally {
				if (acquired) {
					SLIDE_PARSE_SEMAPHORE.release();
				}
			}
		}
	}

	/** 旧版 .doc 只做文本预览：用 poi 的 WordExtractor 取纯文本拼成自包含 html，解析失败返回中文提示 */
	private String renderLegacyWord(InputStream stream) {
		String text;
		try (WordExtractor extractor = new WordExtractor(stream)) {
			text = extractor.getText();
		}
		catch (IOException | RuntimeException e) {
			log.warn("旧版 Word 文档解析失败", e);
			return officeHtmlRenderer.message("该 .doc 文件解析失败，请下载后查看");
		}
		String[] lines = text == null ? new String[0] : text.split("\\R", -1);
		int total = lines.length;
		while (total > 0 && lines[total - 1].isBlank()) {
			total--;
		}
		if (total == 0) {
			return officeHtmlRenderer.message("该 .doc 没有可显示的文本内容，请下载后查看");
		}
		int shown = Math.min(total, MAX_LEGACY_WORD_LINES);
		StringBuilder body = new StringBuilder(
				"<p class=\"note\">旧版 .doc 仅文本预览，排版会丢失，建议下载查看</p><pre>");
		for (int index = 0; index < shown; index++) {
			body.append(HtmlUtils.htmlEscape(lines[index])).append('\n');
		}
		body.append("</pre>");
		if (total > shown) {
			body.append("<p class=\"note\">共 ").append(total).append(" 行，只显示前 ").append(shown).append(" 行</p>");
		}
		return "<!DOCTYPE html><html><head><meta charset=\"utf-8\"><title>文档预览</title><style>"
				+ LEGACY_WORD_PAGE_STYLE + "</style></head><body>" + body + "</body></html>";
	}

	/** 取文件并统一走 canRead 求值：不存在抛 4040，无权限抛 403 */
	private File requireFile(String fileId) {
		if (StringUtils.isBlank(fileId)) {
			throw new ErrorCodeException(ErrorCode.FileNotExists);
		}
		File file = fileMapper.selectById(fileId);
		if (file == null) {
			log.error("未找到对应的文件 {}", fileId);
			throw new ErrorCodeException(ErrorCode.FileNotExists);
		}
		return file;
	}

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
