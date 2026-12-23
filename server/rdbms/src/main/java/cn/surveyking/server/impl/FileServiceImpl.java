package cn.surveyking.server.impl;

import cn.surveyking.server.core.common.PaginationResponse;
import cn.surveyking.server.core.constant.AppConsts;
import cn.surveyking.server.core.constant.ErrorCode;
import cn.surveyking.server.core.constant.LocalStorageNameStrategyEnum;
import cn.surveyking.server.core.constant.LocalStoragePathStrategyEnum;
import cn.surveyking.server.core.constant.StorageTypeEnum;
import cn.surveyking.server.core.exception.ErrorCodeException;
import cn.surveyking.server.core.uitls.*;
import cn.surveyking.server.domain.dto.*;
import cn.surveyking.server.domain.mapper.FileViewMapper;
import cn.surveyking.server.domain.model.Answer;
import cn.surveyking.server.domain.model.File;
import cn.surveyking.server.domain.model.FileFolder;
import cn.surveyking.server.domain.model.FileShare;
import cn.surveyking.server.domain.model.Project;
import cn.surveyking.server.mapper.AnswerMapper;
import cn.surveyking.server.mapper.FileFolderMapper;
import cn.surveyking.server.mapper.FileMapper;
import cn.surveyking.server.mapper.FileShareMapper;
import cn.surveyking.server.service.AnonymousIdentityService;
import cn.surveyking.server.service.FileCatalogService;
import cn.surveyking.server.service.FilePolicyService;
import cn.surveyking.server.service.FileRefService;
import cn.surveyking.server.service.FileService;
import cn.surveyking.server.service.ProjectService;
import cn.surveyking.server.service.SurveyService;
import cn.surveyking.server.storage.StorageProperties;
import cn.surveyking.server.storage.StorageService;
import com.baomidou.mybatisplus.core.toolkit.IdWorker;
import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import com.baomidou.mybatisplus.spring.service.impl.ServiceImpl;
import com.github.benmanes.caffeine.cache.Cache;
import com.github.benmanes.caffeine.cache.Caffeine;
import lombok.RequiredArgsConstructor;
import lombok.SneakyThrows;
import lombok.extern.slf4j.Slf4j;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.core.io.ClassPathResource;
import org.springframework.core.io.InputStreamResource;
import org.springframework.core.io.Resource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpRange;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.MediaTypeFactory;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.cache.annotation.CacheEvict;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.CollectionUtils;
import org.springframework.web.context.request.RequestAttributes;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;
import org.springframework.web.multipart.MultipartFile;

import javax.imageio.IIOImage;
import javax.imageio.ImageIO;
import javax.imageio.ImageReader;
import javax.imageio.ImageWriteParam;
import javax.imageio.ImageWriter;
import javax.imageio.stream.ImageInputStream;
import javax.imageio.stream.ImageOutputStream;
import jakarta.annotation.PostConstruct;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.ValidationException;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.time.Duration;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.util.*;
import java.util.concurrent.Semaphore;
import java.util.concurrent.atomic.AtomicLong;

import static cn.surveyking.server.core.constant.ErrorCode.FileUploadError;

@Service
@Transactional
@RequiredArgsConstructor
@Slf4j
public class FileServiceImpl extends ServiceImpl<FileMapper, File> implements FileService {

	private static final Set<String> SAFE_INLINE_EXTENSIONS = Collections
		.unmodifiableSet(new HashSet<>(Arrays.asList("jpg", "jpeg", "png", "gif", "bmp", "wbmp", "webp", "ico", "pdf",
				"txt", "csv", "md", "json", "log", "mp3", "wav", "aac", "ogg", "mp4", "webm")));

	private static final Map<String, String> EXTRA_MEDIA_TYPES = Map.ofEntries(Map.entry("ico", "image/x-icon"),
			Map.entry("svg", "image/svg+xml"), Map.entry("webp", "image/webp"), Map.entry("tif", "image/tiff"),
			Map.entry("tiff", "image/tiff"), Map.entry("7z", "application/x-7z-compressed"),
			Map.entry("rar", "application/vnd.rar"), Map.entry("md", "text/markdown;charset=utf-8"),
			Map.entry("log", "text/plain;charset=utf-8"));

	private static final Set<SurveySchema.QuestionType> PUBLIC_UPLOAD_TYPES = Collections
		.unmodifiableSet(EnumSet.of(SurveySchema.QuestionType.Upload, SurveySchema.QuestionType.Signature,
				SurveySchema.QuestionType.RichText, SurveySchema.QuestionType.Barcode, SurveySchema.QuestionType.File));

	private static final int DEFAULT_MAX_FILE_COUNT = 20;

	private static final int TRASH_BATCH = 200;

	private static final int MAX_TRASH_ROUNDS = 50;

	private static final DateTimeFormatter TRASH_TIME_FORMAT = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss");

	private static final ZoneId TRASH_ZONE = ZoneId.of("GMT+8");

	private static final String SHARE_URL_PREFIX = "/api/public/share/";

	private static final int MAX_SHARE_EXPIRE_DAYS = 365;

	private static final String ORIGIN_ANSWER = "answer";

	private static final String ORIGIN_QUESTION = "question";

	private static final String ORIGIN_PROJECT = "project";

	private static final String ORIGIN_LOGO = "logo";

	private static final String ORIGIN_IMPORTED = "imported";

	private static final String ORIGIN_MANAGED = "managed";

	private static final String ORIGIN_COURSE = "course";

	/** 个人空间上传：不属于任何业务对象，落到「我的文件」 */
	private static final String ORIGIN_PERSONAL = "personal";

	private static final Set<String> MANAGED_ORIGINS = Set.of("logo", "theme", "question", "answer", "export", "imported");

	private static final int MAX_NATURAL_SORT_SIZE = 1000;

	@org.springframework.beans.factory.annotation.Autowired(required = false)
	@org.springframework.context.annotation.Lazy
	private cn.surveyking.server.service.FileFolderService fileFolderService;

	private static final String ANONYMOUS_ANSWERER = "匿名";

	private static final java.util.regex.Pattern PREVIEW_PATTERN = java.util.regex.Pattern
		.compile("/api/public/preview/([A-Za-z0-9_-]{1,64})");

	private static final float DEFAULT_IMAGE_QUALITY = 0.85f;

	private final StorageService storageService;

	private final FileViewMapper fileViewMapper;

	private final StorageProperties storageProperties;

	private final FileRefService fileRefService;

	private final FileShareMapper fileShareMapper;

	private final FileFolderMapper fileFolderMapper;

	private final FileCatalogService fileCatalogService;

	private final cn.surveyking.server.mapper.ProjectMapper projectMapper;

	private final cn.surveyking.server.mapper.RepoMapper repoMapper;

	private final cn.surveyking.server.mapper.ProjectSessionMapper projectSessionMapper;

	private final FilePermissionEvaluator filePermissionEvaluator;

	private final AnswerMapper answerMapper;

	private final cn.surveyking.server.service.ClassService classService;

	private final FilePolicyService filePolicyService;

	@org.springframework.beans.factory.annotation.Autowired(required = false)
	private org.springframework.context.ApplicationEventPublisher eventPublisher;

	@org.springframework.beans.factory.annotation.Autowired(required = false)
	private cn.surveyking.server.service.FileIngestService fileIngestService;

	@org.springframework.beans.factory.annotation.Autowired(required = false)
	private org.springframework.beans.factory.ObjectProvider<java.util.List<cn.surveyking.server.core.extension.FileExternalStorageExtension>> externalStorageExtensionsProvider;

	private final ObjectProvider<AnonymousIdentityService> anonymousIdentityServiceProvider;

	private final AtomicLong seq = new AtomicLong(System.currentTimeMillis());

	private final Cache<String, UploadRateWindow> publicUploadRateWindows = Caffeine.newBuilder()
		.maximumSize(50_000L)
		.expireAfterAccess(Duration.ofMinutes(5))
		.build();

	private volatile Semaphore uploadPermits;

	@PostConstruct
	void initUploadPermits() {
		uploadPermits = new Semaphore(Math.max(1, storageProperties.getMaxConcurrentUploads()), true);
	}

	private final ProjectService projectService;

	private final SurveyService surveyService;

	@org.springframework.beans.factory.annotation.Autowired(required = false)
	private cn.surveyking.server.mapper.ClassResourceMapper classResourceMapper;

	@org.springframework.beans.factory.annotation.Autowired(required = false)
	private cn.surveyking.server.mapper.ProjectPartnerMapper projectPartnerMapper;

	@org.springframework.beans.factory.annotation.Autowired(required = false)
	private cn.surveyking.server.mapper.RepoPartnerMapper repoPartnerMapper;

	@Override
	@CacheEvict(cacheNames = "fileCache", allEntries = true)
	public void deleteFile(String id) {
		trash(id);
	}

	@Override
	@CacheEvict(cacheNames = "fileCache", allEntries = true)
	public void trash(String fileId) {
		File file = getById(fileId);
		if (file == null) {
			return;
		}
		assertCurrentUserOwnsFile(file);
		softDelete(fileId);
	}

	@Override
	@CacheEvict(cacheNames = "fileCache", allEntries = true)
	public void trashAsManager(String fileId) {
		File file = getById(fileId);
		if (file == null) {
			return;
		}
		softDelete(fileId);
	}

	@Override
	@CacheEvict(cacheNames = "fileCache", allEntries = true)
	public int trashAll(Collection<String> fileIds) {
		if (CollectionUtils.isEmpty(fileIds)) {
			return 0;
		}
		List<String> ids = fileIds.stream().filter(StringUtils::isNotBlank).map(String::trim).distinct().toList();
		if (ids.isEmpty()) {
			return 0;
		}
		if (ids.size() > storageProperties.getMaxListIds()) {
			throw new ErrorCodeException(ErrorCode.FileReferenceInvalid);
		}
		String userId = SecurityContextUtils.getUserId();
		boolean canManage = SecurityContextUtils.hasAuthority(FilePermissionEvaluator.FILE_MANAGE);
		var updateWrapper = Wrappers.<File>lambdaUpdate()
			.in(File::getId, ids)
			.set(File::getDeleted, true)
			.set(File::getDeletedAt, new Date())
			.set(File::getDeletedBy, userId);
		if (!canManage) {
			updateWrapper.eq(File::getCreateBy, userId);
		}
		int updated = getBaseMapper().update(null, updateWrapper);
		return updated;
	}

	/** 批量下载：只打包调用者能读的文件；读不了的写进 skipped.txt，不中断整个下载 */
	@Override
	@SneakyThrows
	public org.springframework.core.io.Resource zipFiles(Collection<String> fileIds) {
		List<String> ids = normalizeIds(fileIds == null ? List.of() : new ArrayList<>(fileIds));
		if (ids.isEmpty()) {
			throw new ErrorCodeException(ErrorCode.FileNotExists);
		}
		if (ids.size() > storageProperties.getMaxListIds()) {
			throw new ErrorCodeException(ErrorCode.FileReferenceInvalid);
		}
		List<File> files = new ArrayList<>();
		List<String> skipped = new ArrayList<>();
		for (String id : ids) {
			File file = getById(id);
			if (file == null) {
				skipped.add(id + "：文件不存在");
				continue;
			}
			if (!filePermissionEvaluator.canRead(file)) {
				skipped.add(id + "：无读取权限");
				continue;
			}
			files.add(file);
		}
		if (files.isEmpty()) {
			throw new AccessDeniedException("选中的文件都没有读取权限");
		}
		java.nio.file.Path tempZip = java.nio.file.Files.createTempFile("xuri-zip-", ".zip");
		Set<String> usedNames = new java.util.HashSet<>();
		long maxZipBytes = 512L * 1024 * 1024;
		long writtenBytes = 0L;
		try (ZipOutputStream zout = new ZipOutputStream(java.nio.file.Files.newOutputStream(tempZip),
				StandardCharsets.UTF_8)) {
			for (File file : files) {
				if (writtenBytes >= maxZipBytes
						|| (file.getFileSize() != null && file.getFileSize() > 0 && writtenBytes + file.getFileSize() > maxZipBytes)) {
					skipped.add(file.getOriginalName() + "：超过批量打包大小上限");
					continue;
				}
				String entryName = uniqueEntryName(file.getOriginalName(), usedNames);
				try (InputStream input = storageService.downloadAsStream(platformOf(file), file.getFilePath())) {
					zout.putNextEntry(new ZipEntry(entryName));
					byte[] buf = new byte[8192];
					int read;
					while ((read = input.read(buf)) != -1) {
						if (writtenBytes + read > maxZipBytes) {
							throw new ErrorCodeException(ErrorCode.FileSizeExceeded);
						}
						zout.write(buf, 0, read);
						writtenBytes += read;
					}
					zout.closeEntry();
				}
				catch (ErrorCodeException e) {
					throw e;
				}
				catch (RuntimeException | IOException e) {
					log.warn("批量打包跳过文件 id={} name={}", file.getId(), file.getOriginalName(), e);
					skipped.add(file.getOriginalName() + "：文件读取失败");
				}
			}
			if (!skipped.isEmpty()) {
				zout.putNextEntry(new ZipEntry("skipped.txt"));
				zout.write(String.join("\n", skipped).getBytes(StandardCharsets.UTF_8));
				zout.closeEntry();
			}
		}
		catch (Exception e) {
			java.nio.file.Files.deleteIfExists(tempZip);
			throw e;
		}
		InputStream zipStream = new java.io.FilterInputStream(java.nio.file.Files.newInputStream(tempZip)) {
			@Override
			public void close() throws IOException {
				try {
					super.close();
				}
				finally {
					java.nio.file.Files.deleteIfExists(tempZip);
				}
			}
		};
		return new InputStreamResource(zipStream);
	}

	/** 只在文件不太大时算 sha256，避免把几十 MB 的附件整个读进内存 */
	private String sha256Of(MultipartFile uploadFile) {
		try {
			if (uploadFile == null || uploadFile.getSize() <= 0 || uploadFile.getSize() > DEDUPE_MAX_BYTES) {
				return null;
			}
			byte[] bytes = uploadFile.getBytes();
			java.security.MessageDigest digest = java.security.MessageDigest.getInstance("SHA-256");
			return java.util.HexFormat.of().formatHex(digest.digest(bytes));
		}
		catch (Exception e) {
			log.debug("计算 sha256 失败，跳过查重", e);
			return null;
		}
	}

	/** 仅在同上传者、同可见性（及指定同目录）下复用已有记录，避免私有/公开可见性与归属串用 */
	private FileView reuseSameContent(UploadFileRequest request, String hash) {
		String currentUserId = SecurityContextUtils.getUserId();
		if (StringUtils.isBlank(currentUserId) || AppConsts.ANONYMOUS_USER_ID.equals(currentUserId)) {
			return null;
		}
		int sharedFlag = Boolean.TRUE.equals(request.getPublicRead()) ? 1 : 0;
		var query = Wrappers.<File>lambdaQuery()
			.eq(File::getSha256, hash)
			.ne(File::getDeleted, true)
			.eq(File::getCreateBy, currentUserId)
			.eq(File::getShared, sharedFlag)
			.eq(File::getVisibility, sharedFlag);
		if (StringUtils.isNotBlank(request.getFolderId())) {
			query.eq(File::getFolderId, request.getFolderId().trim());
		}
		else {
			query.isNull(File::getFolderId);
		}
		File existing = getOne(query.orderByAsc(File::getCreateAt).last("limit 1"));
		if (existing == null) {
			return null;
		}
		if (StringUtils.isNotBlank(request.getOwnerType()) && StringUtils.isNotBlank(request.getOwnerId())) {
			fileRefService.bind(existing.getId(), request.getOwnerType(), request.getOwnerId(),
					request.getQuestionId());
		}
		if (eventPublisher != null && request.getOptions() != null && !request.getOptions().isEmpty()) {
			eventPublisher.publishEvent(new cn.surveyking.server.core.event.FileUploadedEvent(this, existing.getId(),
					existing.getOriginalName(), existing.getMimeType(), existing.getFileSize(),
					existing.getStoragePlatform(), existing.getFilePath(), existing.getOrigin(),
					existing.getCreateBy(), request.getOptions()));
		}
		FileView view = fileViewMapper.toView(existing);
		view.setDuplicate(true);
		return view;
	}

	private static String uniqueEntryName(String originalName, Set<String> used) {
		String name = StringUtils.isBlank(originalName) ? "file" : originalName.replaceAll("[\\\\/:*?\"<>|]", "_");
		if (used.add(name)) {
			return name;
		}
		String base = name;
		String ext = "";
		int dot = name.lastIndexOf('.');
		if (dot > 0) {
			base = name.substring(0, dot);
			ext = name.substring(dot);
		}
		for (int i = 2;; i++) {
			String candidate = base + "(" + i + ")" + ext;
			if (used.add(candidate)) {
				return candidate;
			}
		}
	}

	/** 存储占用：总量、按来源、按目录前 20（只统计未删除文件） */
	@Override
	public StorageStatView storageStat() {
		StorageStatView view = new StorageStatView();
		List<Map<String, Object>> totals = getBaseMapper().selectMaps(
				Wrappers.<File>query().select("count(*) as c", "coalesce(sum(file_size),0) as b").eq("is_deleted", 0));
		if (!totals.isEmpty()) {
			Map<String, Object> row = totals.get(0);
			view.setFileCount(numberOf(row.get("c")));
			view.setTotalBytes(numberOf(row.get("b")));
		}
		for (Map<String, Object> row : getBaseMapper().selectMaps(Wrappers.<File>query()
			.select("origin as k", "count(*) as c", "coalesce(sum(file_size),0) as b")
			.eq("is_deleted", 0)
			.groupBy("origin")
			.orderByDesc("b"))) {
			StorageStatView.Row item = new StorageStatView.Row();
			item.setKey(stringOf(row.get("k")));
			item.setName(originLabel(stringOf(row.get("k"))));
			item.setCount(numberOf(row.get("c")));
			item.setBytes(numberOf(row.get("b")));
			view.getByOrigin().add(item);
		}
		for (Map<String, Object> row : folderStatRows()) {
			StorageStatView.Row item = new StorageStatView.Row();
			item.setKey(stringOf(row.get("k")));
			item.setName(stringOf(row.get("n")));
			item.setCount(numberOf(row.get("c")));
			item.setBytes(numberOf(row.get("b")));
			view.getByFolder().add(item);
		}
		fillTrashStat(view);
		fillSceneStat(view);
		return view;
	}

	/** 回收站占用与保留天数：让管理员知道这部分磁盘什么时候能回收 */
	private void fillTrashStat(StorageStatView view) {
		Map<String, Object> trash = getBaseMapper().selectTrashTotal();
		if (trash != null) {
			view.setTrashCount(numberOf(trash.get("c")));
			view.setTrashBytes(numberOf(trash.get("b")));
		}
		view.setTrashRetentionDays(storageProperties.getTrashRetentionDays());
	}

	/** 三档配额：个人/老师看当前登录用户已用，课程看全部课程来源文件已用 */
	private void fillSceneStat(StorageStatView view) {
		String userId = SecurityContextUtils.getUserId();
		long selfUsed = StringUtils.isBlank(userId) ? 0L
				: Optional.ofNullable(getBaseMapper().selectTotalSizeByCreateBy(userId)).orElse(0L);
		view.getByScene().add(sceneRow(FilePolicyService.SCENE_PERSONAL, "个人", selfUsed));
		view.getByScene().add(sceneRow(FilePolicyService.SCENE_TEACHER, "老师", selfUsed));
		view.getByScene()
			.add(sceneRow(FilePolicyService.SCENE_COURSE, "课程",
					Optional.ofNullable(getBaseMapper().selectTotalSizeByOrigin(ORIGIN_COURSE)).orElse(0L)));
	}

	private StorageStatView.SceneRow sceneRow(String scene, String name, long usedBytes) {
		StorageStatView.SceneRow row = new StorageStatView.SceneRow();
		row.setKey(scene);
		row.setName(name);
		row.setUsedBytes(usedBytes);
		SystemInfo.FilePolicy.FilePolicyRule rule = filePolicyService.effectiveRule(scene);
		row.setMaxFileSizeMb(rule.getMaxFileSizeMb());
		Long quotaMb = rule.getQuotaMb();
		row.setQuotaBytes(quotaMb == null || quotaMb <= 0 ? 0L : megabytesToBytes(quotaMb));
		return row;
	}

	/** 按目录聚合的前 20 名（目录名前端自己查树补，这里只给 id） */
	private List<Map<String, Object>> folderStatRows() {
		return getBaseMapper().selectMaps(Wrappers.<File>query()
			.select("folder_id as k", "(select d.name from t_file_folder d where d.id = t_file.folder_id) as n",
					"count(*) as c", "coalesce(sum(file_size),0) as b")
			.eq("is_deleted", 0)
			.isNotNull("folder_id")
			.ne("folder_id", "")
			.groupBy("folder_id")
			.orderByDesc("b")
			.last("limit 20"));
	}

	private static long numberOf(Object raw) {
		if (raw instanceof Number number) {
			return number.longValue();
		}
		try {
			return raw == null ? 0L : Long.parseLong(String.valueOf(raw));
		}
		catch (NumberFormatException ex) {
			return 0L;
		}
	}

	private static String stringOf(Object raw) {
		return raw == null ? null : String.valueOf(raw);
	}

	private static String originLabel(String origin) {
		return switch (origin == null ? "" : origin) {
			case "answer" -> "答卷附件";
			case "personal" -> "个人文件";
			case "question" -> "题目图片";
			case "project" -> "试卷与题库";
			case "logo" -> "站点与品牌";
			case "imported" -> "导入或纳管";
			case "managed" -> "导入或纳管";
			case "export" -> "导出产物";
			case "legacy" -> "历史遗留";
			case "system" -> "系统生成";
			default -> "其他";
		};
	}

	@Override
	@CacheEvict(cacheNames = "fileCache", allEntries = true)
	public void restore(String fileId) {
		if (StringUtils.isBlank(fileId)) {
			return;
		}
		File trashed = getBaseMapper().selectTrashedById(fileId);
		if (trashed == null) {
			throw new ErrorCodeException(ErrorCode.FileNotExists);
		}
		assertTrashAccess(trashed);
		getBaseMapper().restoreTrashed(fileId);
	}

	@Override
	@CacheEvict(cacheNames = "fileCache", allEntries = true)
	public Map<String, Integer> restoreAll(Collection<String> fileIds) {
		int restored = 0;
		int failed = 0;
		for (String fileId : batchTrashIds(fileIds)) {
			try {
				restore(fileId);
				restored += 1;
			}
			catch (RuntimeException e) {
				failed += 1;
			}
		}
		Map<String, Integer> result = new LinkedHashMap<>();
		result.put("restored", restored);
		result.put("failed", failed);
		return result;
	}

	@Override
	@CacheEvict(cacheNames = "fileCache", allEntries = true)
	public void purgeFromTrash(String fileId) {
		if (StringUtils.isBlank(fileId)) {
			return;
		}
		File trashed = getBaseMapper().selectTrashedById(fileId);
		if (trashed == null) {
			throw new ErrorCodeException(ErrorCode.FileNotExists);
		}
		assertTrashAccess(trashed);
		assertNoActiveRefs(trashed);
		purgeRow(trashed);
	}

	@Override
	@CacheEvict(cacheNames = "fileCache", allEntries = true)
	public Map<String, Integer> purgeAllFromTrash(Collection<String> fileIds) {
		int deleted = 0;
		int failed = 0;
		for (String fileId : batchTrashIds(fileIds)) {
			try {
				purgeFromTrash(fileId);
				deleted += 1;
			}
			catch (RuntimeException e) {
				failed += 1;
			}
		}
		Map<String, Integer> result = new LinkedHashMap<>();
		result.put("deleted", deleted);
		result.put("failed", failed);
		return result;
	}

	@Override
	public int purgeExpiredTrash() {
		int retentionDays = storageProperties.getTrashRetentionDays();
		if (retentionDays <= 0) {
			return 0;
		}
		Date cutoff = new Date(System.currentTimeMillis() - retentionDays * 24L * 60L * 60L * 1000L);
		int removed = 0;
		for (int round = 0; round < MAX_TRASH_ROUNDS; round += 1) {
			List<File> batch = getBaseMapper().selectExpiredTrash(cutoff, TRASH_BATCH);
			if (batch.isEmpty()) {
				break;
			}
			int roundRemoved = 0;
			for (File file : batch) {
				try {
					assertNoActiveRefs(file);
				}
				catch (RuntimeException e) {
					log.debug("回收站过期文件仍被引用，跳过清理 fileId={}: {}", file.getId(), e.getMessage());
					continue;
				}
				purgeRow(file);
				removed += 1;
				roundRemoved += 1;
			}
			if (batch.size() < TRASH_BATCH || roundRemoved == 0) {
				break;
			}
		}
		if (removed > 0) {
			log.info("回收站过期清理：{} 个文件", removed);
		}
		return removed;
	}

	@Override
	public FileShareView createShare(String fileId, Integer days, Integer maxDownloads) {
		File file = getById(fileId);
		if (file == null) {
			throw new ErrorCodeException(ErrorCode.FileNotExists);
		}
		assertCurrentUserOwnsFileOrManager(file);
		int rawDays = days == null || days <= 0 ? storageProperties.getShareExpireDays() : days;
		int expireDays = Math.min(Math.max(rawDays, 1), MAX_SHARE_EXPIRE_DAYS);
		FileShare share = new FileShare().setFileId(fileId)
			.setToken(newShareToken())
			.setExpireAt(new Date(System.currentTimeMillis() + expireDays * 24L * 60L * 60L * 1000L))
			.setMaxDownloads(maxDownloads == null || maxDownloads <= 0 ? null : maxDownloads)
			.setDownloadCount(0)
			.setRevoked(false)
			.setCreatedBy(SecurityContextUtils.getUserId())
			.setCreateAt(new Date());
		fileShareMapper.insert(share);
		return toShareView(share);
	}

	@Override
	public List<FileShareView> listShares(String fileId) {
		if (StringUtils.isBlank(fileId)) {
			return Collections.emptyList();
		}
		File file = getById(fileId);
		if (file == null) {
			throw new ErrorCodeException(ErrorCode.FileNotExists);
		}
		assertCurrentUserOwnsFileOrManager(file);
		Date now = new Date();
		List<FileShare> list = fileShareMapper.selectList(Wrappers.<FileShare>lambdaQuery()
			.eq(FileShare::getFileId, fileId)
			.eq(FileShare::getRevoked, false)
			.and(w -> w.isNull(FileShare::getExpireAt).or().gt(FileShare::getExpireAt, now))
			.orderByDesc(FileShare::getCreateAt));
		return list.stream().map(this::toShareView).toList();
	}

	private FileShareView toShareView(FileShare share) {
		FileShareView view = new FileShareView();
		view.setId(share.getId());
		view.setToken(share.getToken());
		view.setUrl(SHARE_URL_PREFIX + share.getToken());
		view.setExpireAt(share.getExpireAt());
		view.setMaxDownloads(share.getMaxDownloads());
		return view;
	}

	@Override
	public void revokeShare(String shareId) {
		if (StringUtils.isBlank(shareId)) {
			return;
		}
		FileShare share = fileShareMapper.selectById(shareId);
		if (share == null) {
			return;
		}
		File file = getById(share.getFileId());
		if (file == null) {
			if (!Objects.equals(share.getCreatedBy(), SecurityContextUtils.getUserId())
					&& !SecurityContextUtils.hasAuthority(FilePermissionEvaluator.FILE_MANAGE)) {
				throw new AccessDeniedException("无权限操作该分享链接");
			}
		}
		else {
			assertCurrentUserOwnsFileOrManager(file);
		}
		fileShareMapper.update(null,
				Wrappers.<FileShare>lambdaUpdate().eq(FileShare::getId, shareId).set(FileShare::getRevoked, true));
	}

	@Override
	@SneakyThrows
	public ResponseEntity<Resource> loadSharedFile(String token) {
		if (StringUtils.isBlank(token)) {
			throw new AccessDeniedException("分享链接不存在");
		}
		FileShare share = fileShareMapper.selectOne(Wrappers.<FileShare>lambdaQuery().eq(FileShare::getToken, token));
		if (share == null || Boolean.TRUE.equals(share.getRevoked()) || share.getExpireAt() == null
				|| share.getExpireAt().before(new Date())) {
			throw new AccessDeniedException("分享链接已失效");
		}
		File file = getById(share.getFileId());
		if (file == null) {
			throw new ErrorCodeException(ErrorCode.FileNotExists);
		}
		var counter = Wrappers.<FileShare>lambdaUpdate()
			.eq(FileShare::getId, share.getId())
			.setSql("download_count = COALESCE(download_count, 0) + 1");
		if (share.getMaxDownloads() != null && share.getMaxDownloads() > 0) {
			counter.apply("COALESCE(download_count, 0) < max_downloads");
		}
		if (fileShareMapper.update(null, counter) == 0) {
			throw new AccessDeniedException("分享链接已失效");
		}
		ResponseEntity<Resource> response = buildFileResponse(new FileQuery(file.getId()), file);
		HttpHeaders headers = new HttpHeaders();
		headers.putAll(response.getHeaders());
		headers.set(HttpHeaders.CACHE_CONTROL, "private, no-store");
		return ResponseEntity.status(response.getStatusCode()).headers(headers).body(response.getBody());
	}

	@Override
	@CacheEvict(cacheNames = "fileCache", allEntries = true)
	public void deleteByOwner(String ownerType, String ownerId) {
		Set<String> fileIds = new java.util.LinkedHashSet<>(fileRefService.deleteByOwner(ownerType, ownerId));
		if ("project".equals(ownerType)) {

			list(Wrappers.<File>lambdaQuery().eq(File::getProjectId, ownerId))
				.forEach(file -> fileIds.add(file.getId()));
		}
		if (fileIds.isEmpty()) {
			return;
		}
		List<File> candidates = new ArrayList<>();
		for (File file : listByIds(fileIds)) {
			if (StringUtils.isNotBlank(file.getAnswerId()) || fileRefService.countByFile(file.getId()) > 0) {
				continue;
			}
			candidates.add(file);
		}
		trashBatch(candidates);
	}

	@Override
	@CacheEvict(cacheNames = "fileCache", allEntries = true)
	public void deleteByAnswers(Collection<String> answerIds) {
		if (answerIds == null || answerIds.isEmpty()) {
			return;
		}

		List<File> files = list(Wrappers.<File>lambdaQuery()
			.in(File::getAnswerId, answerIds)
			.eq(File::getStorageType, StorageTypeEnum.ANSWER_ATTACHMENT.getType()));
		trashBatch(files);
		log.info("清理答卷附件：答卷 {} 份，文件 {} 个", answerIds.size(), files.size());
	}

	@Override
	@CacheEvict(cacheNames = "fileCache", allEntries = true)
	public void purgeProjectFiles(String projectId) {
		if (StringUtils.isBlank(projectId)) {
			return;
		}

		List<File> files = list(Wrappers.<File>lambdaQuery().eq(File::getProjectId, projectId));
		trashBatch(files);
		log.info("清理项目全部文件：projectId={}，文件 {} 个", projectId, files.size());
	}

	@Override
	@CacheEvict(cacheNames = "fileCache", allEntries = true)
	public void purgeFile(String fileId) {
		if (StringUtils.isBlank(fileId)) {
			return;
		}
		File file = getById(fileId);
		if (file == null) {
			return;
		}
		fileRefService.deleteByFile(fileId);
		removeFileAndPhysical(file);
	}

	@Override
	public void syncOwnerRefs(String ownerType, String ownerId, String html) {
		fileRefService.syncHtml(ownerType, ownerId, html);
	}

	@Override
	@CacheEvict(cacheNames = "fileCache", allEntries = true)
	public void replaceOwnerRefs(String ownerType, String ownerId, String html) {
		Set<String> removed = fileRefService.replaceHtml(ownerType, ownerId, html);
		if (removed.isEmpty()) {
			return;
		}
		List<File> candidates = new ArrayList<>();
		for (File file : listByIds(removed)) {
			if (StringUtils.isNotBlank(file.getAnswerId()) || fileRefService.countByFile(file.getId()) > 0) {
				continue;
			}
			candidates.add(file);
		}
		trashBatch(candidates);
	}

	private void removeFileAndPhysical(File file) {
		if (ORIGIN_MANAGED.equals(file.getOrigin())) {
			fileRefService.deleteByFile(file.getId());
			return;
		}
		purgeRow(file);
	}

	private void softDelete(String fileId) {
		log.info("文件进回收站：fileId={}，operator={}", fileId, SecurityContextUtils.getUserId());
		update(Wrappers.<File>lambdaUpdate()
			.eq(File::getId, fileId)
			.set(File::getDeleted, true)
			.set(File::getDeletedAt, new Date())
			.set(File::getDeletedBy, SecurityContextUtils.getUserId()));
	}

	/**
	 * 彻底删除前校验活跃引用（考试/题库/答卷/班级资料），有引用则拦截并列出引用来源
	 * @param file 待彻底删除的文件
	 * @throws ValidationException 存在活跃引用时
	 */
	private void assertNoActiveRefs(File file) {
		List<String> sources = new ArrayList<>();
		for (var ref : fileRefService.listRefs(file.getId())) {
			if (ref.isExists()) {
				sources.add(ref.getOwnerType() + ":" + StringUtils.defaultIfBlank(ref.getName(), ref.getOwnerId()));
			}
		}
		long classRefs = classResourceMapper == null ? 0
				: classResourceMapper.selectCount(Wrappers.<cn.surveyking.server.domain.model.ClassResource>lambdaQuery()
				.eq(cn.surveyking.server.domain.model.ClassResource::getResourceType,
						cn.surveyking.server.domain.model.ClassResource.TYPE_FILE)
				.eq(cn.surveyking.server.domain.model.ClassResource::getResourceId, file.getId()));
		if (classRefs > 0) {
			sources.add("class:" + classRefs + " 个班级资料");
		}
		if (!sources.isEmpty()) {
			throw new ValidationException("文件仍被引用，无法彻底删除：" + String.join("；", sources));
		}
	}

	private void purgeRow(File file) {
		List<String> paths = new ArrayList<>(2);
		if (StringUtils.isNotBlank(file.getFilePath())) {
			paths.add(file.getFilePath());
		}
		if (StringUtils.isNotBlank(file.getThumbFilePath())) {
			paths.add(file.getThumbFilePath());
		}
		Set<String> referenced = paths.isEmpty() ? Collections.emptySet()
				: getBaseMapper().selectReferencedPaths(paths, Collections.singletonList(file.getId()));
		if (!shouldSkipPhysicalDelete(file)) {
			deleteUnreferencedBlobs(paths, referenced, platformOf(file));
		}
		fileRefService.deleteByFile(file.getId());
		fileShareMapper.delete(Wrappers.<FileShare>lambdaQuery().eq(FileShare::getFileId, file.getId()));
		getBaseMapper().deletePhysically(file.getId());
	}

	private void trashBatch(List<File> files) {
		if (CollectionUtils.isEmpty(files)) {
			return;
		}
		java.util.List<String> trashed = new ArrayList<>();
		for (File file : files) {
			if (ORIGIN_MANAGED.equals(file.getOrigin())) {
				continue;
			}
			softDelete(file.getId());
			trashed.add(file.getId() + ":" + file.getOriginalName());
		}
		if (!trashed.isEmpty()) {
			log.info("引用消失，文件进回收站 {} 个：{}", trashed.size(), trashed);
		}
	}

	private List<String> batchTrashIds(Collection<String> fileIds) {
		if (CollectionUtils.isEmpty(fileIds)) {
			return Collections.emptyList();
		}
		List<String> ids = fileIds.stream().filter(StringUtils::isNotBlank).map(String::trim).distinct().toList();
		if (ids.size() > storageProperties.getMaxListIds()) {
			throw new ErrorCodeException(ErrorCode.FileReferenceInvalid);
		}
		return ids;
	}

	/**
	 * 回收站时间筛选参数：支持 yyyy-MM-dd、yyyy-MM-dd HH:mm、yyyy-MM-dd HH:mm:ss 与 ISO-8601；只有日期时上限取当天
	 * 23:59:59
	 */
	private Date parseTrashBound(String text, boolean upper) {
		String value = StringUtils.trimToNull(text);
		if (value == null) {
			return null;
		}
		String normalized = value.replace('T', ' ');
		if (normalized.length() > 19) {
			normalized = normalized.substring(0, 19);
		}
		boolean dateOnly = normalized.length() == 10;
		LocalDateTime time;
		try {
			if (dateOnly) {
				time = LocalDate.parse(normalized).atStartOfDay();
			}
			else {
				time = LocalDateTime.parse(normalized.length() == 16 ? normalized + ":00" : normalized,
						TRASH_TIME_FORMAT);
			}
		}
		catch (DateTimeParseException e) {
			throw new ValidationException("进回收站时间格式不正确：" + value);
		}
		if (upper && dateOnly) {
			time = time.plusDays(1).minusSeconds(1);
		}
		return Date.from(time.atZone(TRASH_ZONE).toInstant());
	}

	private void deleteUnreferencedBlobs(List<String> paths, Set<String> referenced, String platform) {
		for (String path : paths) {
			if (!referenced.contains(path)) {
				storageService.deleteFile(platform, path);
			}
		}
	}

	/** 目录写入判定：系统抽屉只认 file:manage，班级目录只认本班老师，个人目录只认本人，只读挂载目录禁止写入 */
	private boolean isWritableFolder(FileFolder folder) {
		if (folder == null) {
			return false;
		}
		if (isExternalReadOnlyFolder(folder)) {
			return false;
		}
		String ownerType = folder.getOwnerType();
		if ("system".equals(ownerType)) {
			return SecurityContextUtils.hasAuthority(FilePermissionEvaluator.FILE_MANAGE);
		}
		if ("biz".equals(ownerType)) {
			if (SecurityContextUtils.isAdmin() || SecurityContextUtils.hasAuthority(FilePermissionEvaluator.FILE_MANAGE)) {
				return true;
			}
			String name = folder.getName();
			if (StringUtils.isNotBlank(folder.getParentId()) && (SecurityContextUtils.hasAuthority("course:manage")
					|| SecurityContextUtils.hasAuthority("course:vod:manage"))) {
				FileFolder parent = fileFolderMapper.selectById(folder.getParentId());
				if (parent != null && ("课程".equals(parent.getName()) || "course".equalsIgnoreCase(parent.getOwnerId())
						|| (name != null && name.contains("课程")))) {
					return true;
				}
			}
			return "course".equalsIgnoreCase(folder.getOwnerId())
					&& (SecurityContextUtils.hasAuthority("course:manage")
							|| SecurityContextUtils.hasAuthority("course:vod:manage"));
		}
		if ("dept".equals(ownerType)) {
			return StringUtils.isNotBlank(folder.getOwnerId()) && canManageClassFolder(folder.getOwnerId());
		}
		return "user".equals(ownerType) && Objects.equals(folder.getOwnerId(), SecurityContextUtils.getUserId());
	}

	/** 班级目录只能班级管理员或有 file:manage 的人写；判定委托给教学模块，避免这里再抄一份口径 */
	private boolean canManageClassFolder(String classId) {
		if (SecurityContextUtils.hasAuthority(FilePermissionEvaluator.FILE_MANAGE)) {
			return true;
		}
		try {
			classService.assertManage(classId);
			return true;
		}
		catch (RuntimeException ex) {
			return false;
		}
	}

	private void fillRefCount(List<FileView> views) {
		if (CollectionUtils.isEmpty(views)) {
			return;
		}
		List<String> ids = views.stream().map(FileView::getId).filter(StringUtils::isNotBlank).toList();
		if (ids.isEmpty()) {
			return;
		}
		Map<String, Long> counts = new HashMap<>();
		for (Map<String, Object> row : getBaseMapper().selectRefCounts(ids)) {
			Object fileId = row.get("fileId");
			Object refCount = row.get("refCount");
			if (fileId != null && refCount instanceof Number number) {
				counts.put(fileId.toString(), number.longValue());
			}
		}
		views.forEach(view -> view.setRefCount(counts.getOrDefault(view.getId(), 0L)));
	}

	private void fillAnswerOwner(List<FileView> views) {
		if (CollectionUtils.isEmpty(views)) {
			return;
		}
		List<String> answerIds = views.stream()
			.map(FileView::getAnswerId)
			.filter(StringUtils::isNotBlank)
			.distinct()
			.toList();
		if (answerIds.isEmpty()) {
			return;
		}
		Map<String, Map<String, Object>> owners = new HashMap<>();
		for (Map<String, Object> row : answerMapper.selectMaps(Wrappers.<Answer>query()
			.select("id", "answerer_name", "create_at", "is_anonymous",
					"(select s.name from t_project_session s where s.id = t_answer.session_id) as session_name")
			.in("id", answerIds))) {
			if (row.get("id") != null) {
				owners.put(String.valueOf(row.get("id")), row);
			}
		}
		views.forEach(view -> {
			Map<String, Object> row = StringUtils.isBlank(view.getAnswerId()) ? null : owners.get(view.getAnswerId());
			if (row == null) {
				return;
			}
			Object anonymous = row.get("is_anonymous");
			boolean hidden = anonymous instanceof Boolean flag ? flag
					: anonymous != null && ((Number) anonymous).intValue() == 1;
			Object answererName = row.get("answerer_name");
			view.setAnswererName(
					hidden ? ANONYMOUS_ANSWERER : (answererName == null ? null : String.valueOf(answererName)));
			Object createAt = row.get("create_at");
			view.setAnswerCreateAt(createAt instanceof Date date ? date : null);
			Object sessionName = row.get("session_name");
			view.setSessionName(sessionName == null ? null : String.valueOf(sessionName));
		});
	}

	private String platformOf(File file) {
		return StringUtils.isNotBlank(file.getStoragePlatform()) ? file.getStoragePlatform()
				: storageProperties.getDefaultPlatform();
	}

	private String newShareToken() {
		return UUID.randomUUID().toString().replace("-", "");
	}

	private void assertTrashAccess(File trashed) {
		if (Objects.equals(trashed.getCreateBy(), SecurityContextUtils.getUserId())
				|| SecurityContextUtils.hasAuthority(FilePermissionEvaluator.FILE_MANAGE)) {
			return;
		}
		throw new AccessDeniedException("无权限操作该回收站文件");
	}

	private void assertCurrentUserOwnsFileOrManager(File file) {
		if (file == null || Objects.equals(file.getCreateBy(), SecurityContextUtils.getUserId())
				|| SecurityContextUtils.hasAuthority(FilePermissionEvaluator.FILE_MANAGE)) {
			return;
		}
		throw new AccessDeniedException("无权限操作该文件");
	}

	@Override
	public FileView upload(UploadFileRequest request) {
		Semaphore permits = uploadPermits;
		if (permits != null && !permits.tryAcquire()) {
			throw new ErrorCodeException(ErrorCode.FileUploadRateExceeded);
		}
		try {
			return doUpload(request);
		}
		finally {
			if (permits != null) {
				permits.release();
			}
		}
	}

	private FileView doUpload(UploadFileRequest request) {
		MultipartFile uploadFile = request.getFile();
		if (uploadFile == null || uploadFile.isEmpty()) {
			throw new ErrorCodeException(FileUploadError);
		}
		String originalName = validateOriginalFilename(uploadFile.getOriginalFilename());
		String extName = StringUtils.substringAfterLast(originalName, ".");
		String fileId = NanoIdUtils.randomNanoId();
		SurveySchema uploadSchema = null;

		if (Boolean.TRUE.equals(request.getPublicUpload())) {
			if (StringUtils.isEmpty(request.getProjectId()) || StringUtils.isEmpty(request.getQuestionId())) {
				throw new ErrorCodeException(FileUploadError);
			}
			ProjectView projectView = projectService.getProject(request.getProjectId());
			surveyService.validateProject(projectView);
			uploadSchema = findUploadSchema(projectView.getSurvey(), request.getQuestionId());
			if (uploadSchema == null) {
				throw new ErrorCodeException(FileUploadError);
			}
			if (!PUBLIC_UPLOAD_TYPES.contains(uploadSchema.getType())) {
				throw new ErrorCodeException(FileUploadError);
			}
			if (SurveySchema.QuestionType.Barcode.equals(uploadSchema.getType())) {
				request.setFileType(AppConsts.FileType.BARCODE);
			}
			else if (SurveySchema.QuestionType.RichText.equals(uploadSchema.getType())) {
				request.setFileType(AppConsts.FileType.QUESTION_IMAGE);
			}
			else {
				request.setFileType(StorageTypeEnum.ANSWER_ATTACHMENT.getType());
			}
		}

		validateUploadOwnerAndVisibility(request);
		assertUploadAllowed(request, uploadSchema, originalName, extName);
		validateMagicBytes(uploadFile, extName);
		assertUploadSize(request, uploadSchema, uploadFile.getSize());
		assertPolicyQuota(request, uploadSchema, uploadFile.getSize());
		if (Boolean.TRUE.equals(request.getPublicUpload())) {
			assertPublicUploadRate(request.getProjectId());
			assertProjectStorageQuota(request.getProjectId(), uploadFile.getSize());
		}

		if (isSupportImage(originalName)) {

			uploadFile = sanitizeImage(uploadFile, originalName);
			request.setFile(uploadFile);
		}

		String duplicateHash = Boolean.TRUE.equals(request.getPublicUpload()) ? null : sha256Of(uploadFile);
		if (duplicateHash != null) {
			FileView reused = reuseSameContent(request, duplicateHash);
			if (reused != null) {
				return reused;
			}
		}

		String fileName = getFileNameByStrategy(originalName);
		String filePath = Boolean.TRUE.equals(request.getPublicUpload())
				? buildPublicFilePath(request, fileId, fileName) : getFilePathByStrategy(request, fileId, fileName);
		File file = new File();
		file.setId(fileId);
		file.setStorageType(request.getFileType());
		file.setOriginalName(originalName);
		file.setFileName(fileName);
		file.setFilePath(filePath);
		boolean publicRead = Boolean.TRUE.equals(request.getPublicUpload())
				? SurveySchema.QuestionType.RichText.equals(uploadSchema.getType())
				: Boolean.TRUE.equals(request.getPublicRead());
		file.setShared(publicRead ? 1 : 0);
		file.setVisibility(publicRead ? 1 : 0);
		file.setOrigin(resolveOrigin(request, uploadSchema));
		file.setMimeType(uploadFile.getContentType());
		file.setStoragePlatform(storageProperties.getDefaultPlatform());
		String ownerType = request.getOwnerType();
		String ownerId = request.getOwnerId();
		String ownerProjectId = Boolean.TRUE.equals(request.getPublicUpload()) ? request.getProjectId()
				: "project".equals(ownerType) ? ownerId : null;
		file.setProjectId(ownerProjectId);
		boolean anonymousOwner = applyAnonymousUploadOwner(file);
		if (Boolean.TRUE.equals(request.getPublicUpload()) && SecurityContextUtils.isAnonymous()) {
			AnonymousIdentityService anonService = anonymousIdentityServiceProvider.getIfAvailable();
			if (anonService != null) {
				String subjectId = anonService.ensureSubject(ContextHelper.getCurrentHttpRequest(),
						ContextHelper.getCurrentHttpResponse());
				file.setAnonymousSubjectId(subjectId);
			}
		}
		String bizType = bizTypeOf(request, file.getOrigin());
		String bizId = bizIdOf(request, file.getOrigin(), ownerProjectId);
		String requestedFolderId = Boolean.TRUE.equals(request.getPublicUpload()) ? null : request.getFolderId();
		file.setFolderId(
				resolveFolderId(requestedFolderId, file.getOrigin(), bizType, bizId, bizNameOf(bizType, bizId)));
		file.setQuestionId(request.getQuestionId());
		file.setFileSize(uploadFile.getSize());
		file.setSha256(duplicateHash);

		String platform = storageProperties.getDefaultPlatform();
		String barcodeContent = null;
		String thumbImagePath = null;
		try {
			if (AppConsts.FileType.BARCODE == request.getFileType()) {
				barcodeContent = BarcodeReader.readBarcode(uploadFile.getInputStream());
			}
			if (isSupportImage(originalName)) {
				thumbImagePath = storageService.getThumbImageFilePath(platform, filePath);
				try (InputStream inputStream = uploadFile.getInputStream()) {
					storageService.uploadFile(platform, storageService.generateThumbImage(inputStream), thumbImagePath);
					file.setThumbFilePath(thumbImagePath);
				}
			}
			storageService.uploadFile(platform, uploadFile.getInputStream(), filePath);
			save(file);
			if (StringUtils.isNotBlank(request.getOwnerType()) && StringUtils.isNotBlank(request.getOwnerId())) {
				fileRefService.bind(fileId, request.getOwnerType(), request.getOwnerId(), request.getQuestionId());
			}
			if (eventPublisher != null) {
				eventPublisher.publishEvent(new cn.surveyking.server.core.event.FileUploadedEvent(this, fileId,
						originalName, file.getMimeType(), file.getFileSize(), platform, filePath, file.getOrigin(),
						file.getCreateBy(), request.getOptions()));
			}
			FileView fileView = fileViewMapper.toView(file);
			if (anonymousOwner) {
				fileView.setCreateBy(AppConsts.ANONYMOUS_USER_ID);
			}
			fileView.setQuestionId(file.getQuestionId());
			fileView.setContent(barcodeContent);
			return fileView;
		}
		catch (Exception e) {
			storageService.deleteFile(platform, filePath);
			storageService.deleteFile(platform, thumbImagePath);
			if (e instanceof RuntimeException) {
				throw (RuntimeException) e;
			}
			throw new ErrorCodeException(FileUploadError);
		}
	}

	/** 匿名上传落库前定归属：当前无登录用户时把 create_by 记为该文件所属考试的创建老师，返回是否改写了归属；取不到项目或创建人则保持匿名，不影响上传 */
	private boolean applyAnonymousUploadOwner(File file) {
		String userId = SecurityContextUtils.getUserId();
		if (StringUtils.isNotBlank(userId) && !AppConsts.ANONYMOUS_USER_ID.equals(userId)) {
			return false;
		}
		String ownerId = projectCreatorId(file.getProjectId());
		if (StringUtils.isBlank(ownerId)) {
			return false;
		}
		file.setCreateBy(ownerId);
		log.info("[file-upload] 匿名上传归属考试创建老师 projectId={} createBy={}", file.getProjectId(), ownerId);
		return true;
	}

	/** 取考试创建老师 id；项目 id 为空、项目不存在或没有创建人时返回 null */
	private String projectCreatorId(String projectId) {
		if (StringUtils.isBlank(projectId)) {
			return null;
		}
		Project project = projectMapper.selectById(projectId);
		return project == null ? null : project.getCreateBy();
	}

	/** 根据存储配置，按照指定规则生成相应的文件名；返回 文件名 */
	private String getFileNameByStrategy(String originalName) {
		String strategy = storageProperties.getLocal().getNameStrategy();
		int idx = originalName.lastIndexOf('.');
		if (idx <= 0 || idx == originalName.length() - 1) {
			throw new ErrorCodeException(FileUploadError);
		}
		String fileType = originalName.substring(idx);
		if (LocalStorageNameStrategyEnum.SEQ_ADN_ORIGINAL_NAME.getStrategy().equals(strategy)) {
			return seq.incrementAndGet() + "_" + originalName;
		}
		else if (LocalStorageNameStrategyEnum.ORIGINAL_NAME_AND_SEQ.getStrategy().equals(strategy)) {
			return originalName.substring(0, idx) + "_" + seq.incrementAndGet() + fileType;
		}
		else if (LocalStorageNameStrategyEnum.SEQ.getStrategy().equals(strategy)) {
			return seq.incrementAndGet() + fileType;
		}
		else {
			return UUID.randomUUID().toString().replace("-", "") + fileType;
		}
	}

	/** 根据本地存储配置，生成不同方式的文件保存路径；返回 文件保存路径 */
	private String getFilePathByStrategy(UploadFileRequest request, String fileId, String fileName) {
		String strategy = storageProperties.getLocal().getPathStrategy();
		if (LocalStoragePathStrategyEnum.BY_ID.getStrategy().equals(strategy)) {
			String basePath = sanitizeBasePath(request.getBasePath());
			return (StringUtils.isBlank(basePath) ? "" : basePath + java.io.File.separator) + fileId
					+ java.io.File.separator + fileName;
		}
		else if (LocalStoragePathStrategyEnum.BY_DATE.getStrategy().equals(strategy)) {
			String dateFormat = storageProperties.getLocal().getDateFormat();
			DateTimeFormatter dateTimeFormatter = DateTimeFormatter.ofPattern(dateFormat);
			LocalDate now = LocalDate.now();
			dateFormat = now.format(dateTimeFormatter)
				.replace("/", java.io.File.separator)
				.replace("\\", java.io.File.separator);
			return dateFormat + java.io.File.separator + fileId + java.io.File.separator + fileName;
		}
		else {
			return fileId + java.io.File.separator + fileName;
		}
	}

	private String buildPublicFilePath(UploadFileRequest request, String fileId, String fileName) {
		return String.join(java.io.File.separator, "public", safePathSegment(request.getProjectId()),
				safePathSegment(request.getQuestionId()), fileId, fileName);
	}

	private String validateOriginalFilename(String originalName) {
		if (StringUtils.isBlank(originalName) || originalName.length() > 255 || ".".equals(originalName)
				|| "..".equals(originalName) || originalName.indexOf('/') >= 0 || originalName.indexOf('\\') >= 0
				|| originalName.chars().anyMatch(ch -> ch == 0 || ch < 0x20 || ch == 0x7f)) {
			throw new ErrorCodeException(FileUploadError);
		}
		return originalName;
	}

	/** 找可上传的题目：数据类题型之外，文件题的「上传文件」作答也允许 */
	private SurveySchema findUploadSchema(SurveySchema root, String questionId) {
		if (root == null || StringUtils.isBlank(questionId)) {
			return null;
		}
		if (questionId.equals(root.getId()) && root.getType() != null
				&& (SurveySchema.QuestionType.dataType().contains(root.getType())
						|| PUBLIC_UPLOAD_TYPES.contains(root.getType()))) {
			return root;
		}
		if (root.getChildren() != null) {
			for (SurveySchema child : root.getChildren()) {
				SurveySchema hit = findUploadSchema(child, questionId);
				if (hit != null) {
					return hit;
				}
			}
		}
		return null;
	}

	/** 上传校验：先按题目配置拦，再按当前档位的文件策略拦（策略比题目更宽时以题目为准） */
	private void validateMagicBytes(MultipartFile file, String extName) {
		if (file == null || file.isEmpty() || StringUtils.isBlank(extName)) {
			return;
		}
		String ext = extName.toLowerCase(Locale.ROOT);
		byte[] head = new byte[12];
		int n;
		try (InputStream in = file.getInputStream()) {
			n = in.read(head);
		}
		catch (IOException e) {
			throw new ErrorCodeException(ErrorCode.FileUploadError);
		}
		boolean ok = switch (ext) {
			case "pdf" -> n >= 4 && head[0] == '%' && head[1] == 'P' && head[2] == 'D' && head[3] == 'F';
			case "zip", "docx", "xlsx", "pptx" -> n >= 4 && head[0] == 'P' && head[1] == 'K'
					&& ((head[2] == 3 && head[3] == 4) || (head[2] == 5 && head[3] == 6));
			case "doc", "xls", "ppt" -> n >= 4 && (head[0] & 0xFF) == 0xD0 && (head[1] & 0xFF) == 0xCF
					&& (head[2] & 0xFF) == 0x11 && (head[3] & 0xFF) == 0xE0;
			case "mp4", "m4a" -> n >= 8 && head[4] == 'f' && head[5] == 't' && head[6] == 'y' && head[7] == 'p';
			case "mp3" -> n >= 3 && ((head[0] == 'I' && head[1] == 'D' && head[2] == '3')
					|| ((head[0] & 0xFF) == 0xFF && (head[1] & 0xE0) == 0xE0));
			case "webp" -> n >= 12 && head[0] == 'R' && head[1] == 'I' && head[2] == 'F' && head[3] == 'F'
					&& head[8] == 'W' && head[9] == 'E' && head[10] == 'B' && head[11] == 'P';
			case "ico" -> n >= 6 && head[0] == 0x00 && head[1] == 0x00 && (head[2] == 0x01 || head[2] == 0x02)
					&& head[3] == 0x00 && (head[4] != 0 || head[5] != 0);
			case "png" -> n >= 8 && (head[0] & 0xFF) == 0x89 && head[1] == 'P' && head[2] == 'N' && head[3] == 'G'
					&& head[4] == 0x0D && head[5] == 0x0A && head[6] == 0x1A && head[7] == 0x0A;
			case "jpg", "jpeg" -> n >= 3 && (head[0] & 0xFF) == 0xFF && (head[1] & 0xFF) == 0xD8
					&& (head[2] & 0xFF) == 0xFF;
			case "gif" -> n >= 6 && head[0] == 'G' && head[1] == 'I' && head[2] == 'F' && head[3] == '8'
					&& (head[4] == '7' || head[4] == '9') && head[5] == 'a';
			case "bmp" -> n >= 2 && head[0] == 'B' && head[1] == 'M';
			default -> true;
		};
		if (!ok) {
			throw new ErrorCodeException(ErrorCode.FileUploadError);
		}
	}

	private void assertUploadAllowed(UploadFileRequest request, SurveySchema uploadSchema, String originalName,
			String extName) {
		assertQuestionAccepts(uploadSchema, originalName, extName);
		assertPolicyAccepts(request, uploadSchema, extName);
	}

	private void assertQuestionAccepts(SurveySchema uploadSchema, String originalName, String extName) {
		if (!isAllowedExtension(extName)) {
			throw new ErrorCodeException(FileUploadError);
		}
		if (uploadSchema != null) {
			SurveySchema.Attribute attribute = getUploadAttribute(uploadSchema);
			String fileAccept = attribute.getFileAccept();
			if (StringUtils.isNotEmpty(fileAccept)) {
				boolean notAllowExtension = Arrays.stream(fileAccept.split(","))
					.map(type -> type.trim().replaceFirst("^\\.", ""))
					.noneMatch(type -> type.equalsIgnoreCase(extName));
				if (notAllowExtension) {
					throw new ErrorCodeException(FileUploadError);
				}
			}
			if ((SurveySchema.QuestionType.Signature.equals(uploadSchema.getType())
					|| SurveySchema.QuestionType.RichText.equals(uploadSchema.getType())
					|| SurveySchema.QuestionType.Barcode.equals(uploadSchema.getType()))
					&& !isSupportImage(originalName)) {
				throw new ErrorCodeException(FileUploadError);
			}
		}
	}

	private void assertUploadSize(UploadFileRequest request, SurveySchema uploadSchema, long size) {
		if (size <= 0) {
			throw new ErrorCodeException(FileUploadError);
		}
		long limitMb;
		long limit;
		if (uploadSchema != null) {
			long publicFallbackMb = filePolicyService.effectivePublicMaxFileSizeMb();
			limit = toBytes(getUploadAttribute(uploadSchema).getMaxFileSize(), publicFallbackMb);
			limitMb = Math.max(1L, limit / (1024L * 1024L));
		}
		else if (SecurityContextUtils.isAdmin()) {
			limitMb = filePolicyService.effectiveGlobalMaxFileSizeMb();
			limit = megabytesToBytes(limitMb);
		}
		else {
			Long policyMb = filePolicyService.effectiveRule(policyScene(request, null)).getMaxFileSizeMb();
			limitMb = policyMb != null && policyMb > 0 ? Math.min(policyMb, 5120L)
					: filePolicyService.effectiveGlobalMaxFileSizeMb();
			limit = megabytesToBytes(limitMb);
		}
		if (limit > 0 && size > limit) {
			throw new ErrorCodeException(ErrorCode.FileSizeExceeded,
					"文件超过单文件大小上限（当前上限 " + limitMb + " MB），可在「系统设置 → 存储与上传限制」中调整");
		}
	}

	private boolean isAllowedExtension(String extName) {
		return Arrays.stream(FileUtils.ALLOWED_EXTENSIONS).anyMatch(ext -> ext.equalsIgnoreCase(extName));
	}

	/** 档位扩展名限制：未配置表示沿用全局白名单；管理员不受档位限制 */
	private void assertPolicyAccepts(UploadFileRequest request, SurveySchema uploadSchema, String extName) {
		if (SecurityContextUtils.isAdmin()) {
			return;
		}
		List<String> allowed = filePolicyService.effectiveRule(policyScene(request, uploadSchema)).getAllowedTypes();
		if (allowed == null || allowed.isEmpty()) {
			return;
		}
		boolean accepted = allowed.stream().anyMatch(type -> type.equalsIgnoreCase(extName));
		if (!accepted) {
			throw new ErrorCodeException(FileUploadError);
		}
	}

	/** 校验上传请求的 ownerType / ownerId / publicRead，防止普通用户伪造课程上传、越权挂载他人业务对象或强制公开可读 */
	private void validateUploadOwnerAndVisibility(UploadFileRequest request) {
		if (Boolean.TRUE.equals(request.getPublicUpload())) {
			request.setOwnerType(null);
			request.setOwnerId(null);
			request.setPublicRead(null);
			return;
		}
		String ownerType = StringUtils.trimToNull(request.getOwnerType());
		String ownerId = StringUtils.trimToNull(request.getOwnerId());
		request.setOwnerType(ownerType);
		request.setOwnerId(ownerId);
		boolean isAdminOrManager = SecurityContextUtils.isAdmin()
				|| SecurityContextUtils.hasAuthority(FilePermissionEvaluator.FILE_MANAGE);
		if (Boolean.TRUE.equals(request.getPublicRead())
				&& !Boolean.TRUE.equals(request.getAllowAvatarPublicRead())
				&& !canSetPublicRead(isAdminOrManager)) {
			throw new AccessDeniedException("无权限设置公开可读文件");
		}
		if (ownerType == null) {
			return;
		}
		String userId = SecurityContextUtils.getUserId();
		switch (ownerType) {
			case ORIGIN_COURSE -> {
				if (!canUploadCourseFile(isAdminOrManager)) {
					throw new AccessDeniedException("无权限上传课程文件");
				}
			}
			case "project" -> {
				if (ownerId == null) {
					throw new ErrorCodeException(ErrorCode.FileReferenceInvalid);
				}
				if (!isAdminOrManager) {
					Project project = projectMapper.selectById(ownerId);
					if (project == null || !canWriteProject(project, userId)) {
						throw new AccessDeniedException("无权限向该项目上传文件");
					}
				}
			}
			case "repo" -> {
				if (ownerId == null) {
					throw new ErrorCodeException(ErrorCode.FileReferenceInvalid);
				}
				if (!isAdminOrManager) {
					cn.surveyking.server.domain.model.Repo repo = repoMapper.selectById(ownerId);
					if (repo == null || !canWriteRepo(repo, userId)) {
						throw new AccessDeniedException("无权限向该题库上传文件");
					}
				}
			}
			case "answer" -> {
				if (ownerId == null) {
					throw new ErrorCodeException(ErrorCode.FileReferenceInvalid);
				}
				if (!isAdminOrManager) {
					Answer answer = answerMapper.selectById(ownerId);
					if (answer == null || (!Objects.equals(answer.getCreateBy(), userId)
							&& !canWriteProjectById(answer.getProjectId(), userId))) {
						throw new AccessDeniedException("无权限向该答卷绑定文件");
					}
				}
			}
			default -> throw new ErrorCodeException(ErrorCode.FileReferenceInvalid);
		}
	}

	private boolean canSetPublicRead(boolean isAdminOrManager) {
		return isAdminOrManager || SecurityContextUtils.hasAuthority("project:create")
				|| SecurityContextUtils.hasAuthority("project:update")
				|| SecurityContextUtils.hasAuthority("repo:create")
				|| SecurityContextUtils.hasAuthority("repo:update")
				|| SecurityContextUtils.hasAuthority("system:setting:update")
				|| SecurityContextUtils.hasAuthority("notice:manage:system")
				|| SecurityContextUtils.hasAuthority("notice:manage:class");
	}

	private boolean canUploadCourseFile(boolean isAdminOrManager) {
		return isAdminOrManager || SecurityContextUtils.hasAuthority("course:create")
				|| SecurityContextUtils.hasAuthority("course:update")
				|| SecurityContextUtils.hasAuthority("class:manage")
				|| SecurityContextUtils.hasAuthority("ROLE_teacher");
	}

	private boolean canWriteProjectById(String projectId, String userId) {
		if (StringUtils.isBlank(projectId)) {
			return false;
		}
		Project project = projectMapper.selectById(projectId);
		return project != null && canWriteProject(project, userId);
	}

	@org.springframework.beans.factory.annotation.Autowired(required = false)
	private cn.surveyking.server.service.UserDeptScopeService userDeptScopeService;

	private boolean canWriteProject(Project project, String userId) {
		if (Objects.equals(project.getCreateBy(), userId)) {
			return true;
		}
		if (projectPartnerMapper != null && StringUtils.isNotBlank(userId)) {
			java.util.Set<String> deptScope = userDeptScopeService != null
					? userDeptScopeService.resolveDeptScope(userId) : java.util.Collections.emptySet();
			return projectPartnerMapper.selectCount(Wrappers.<cn.surveyking.server.domain.model.ProjectPartner>lambdaQuery()
					.eq(cn.surveyking.server.domain.model.ProjectPartner::getProjectId, project.getId())
					.and(w -> {
						w.eq(cn.surveyking.server.domain.model.ProjectPartner::getUserId, userId);
						if (deptScope != null && !deptScope.isEmpty()) {
							w.or().isNotNull(cn.surveyking.server.domain.model.ProjectPartner::getGroupId)
									.in(cn.surveyking.server.domain.model.ProjectPartner::getGroupId, deptScope);
						}
					})) > 0;
		}
		return false;
	}

	private boolean canWriteRepo(cn.surveyking.server.domain.model.Repo repo, String userId) {
		if (Objects.equals(repo.getCreateBy(), userId)) {
			return true;
		}
		if (repoPartnerMapper != null && StringUtils.isNotBlank(userId)) {
			java.util.Set<String> deptScope = userDeptScopeService != null
					? userDeptScopeService.resolveDeptScope(userId) : java.util.Collections.emptySet();
			return repoPartnerMapper.selectList(Wrappers.<cn.surveyking.server.domain.model.RepoPartner>lambdaQuery()
					.eq(cn.surveyking.server.domain.model.RepoPartner::getRepoId, repo.getId())
					.and(w -> {
						w.eq(cn.surveyking.server.domain.model.RepoPartner::getUserId, userId);
						if (deptScope != null && !deptScope.isEmpty()) {
							w.or().isNotNull(cn.surveyking.server.domain.model.RepoPartner::getDeptId)
									.in(cn.surveyking.server.domain.model.RepoPartner::getDeptId, deptScope);
						}
					}))
					.stream()
					.anyMatch(p -> (p.getAccessLevel() == null ? 2 : p.getAccessLevel()) >= 2);
		}
		return false;
	}

	/** 档位判定：课程上传走课程规则，其余按当前登录身份（老师/个人） */
	private String policyScene(UploadFileRequest request, SurveySchema uploadSchema) {
		boolean isAdminOrManager = SecurityContextUtils.isAdmin()
				|| SecurityContextUtils.hasAuthority(FilePermissionEvaluator.FILE_MANAGE);
		if (request != null && ORIGIN_COURSE.equals(request.getOwnerType()) && canUploadCourseFile(isAdminOrManager)) {
			return FilePolicyService.SCENE_COURSE;
		}
		return filePolicyService.currentScene();
	}

	/** 档位配额：按人（个人/老师）或按来源（课程）累计未删除文件的大小 */
	private void assertPolicyQuota(UploadFileRequest request, SurveySchema uploadSchema, long size) {
		if (SecurityContextUtils.isAdmin()) {
			return;
		}
		String scene = policyScene(request, uploadSchema);
		Long quotaMb = filePolicyService.effectiveRule(scene).getQuotaMb();
		if (quotaMb == null || quotaMb <= 0) {
			return;
		}
		long quota = megabytesToBytes(quotaMb);
		if (quota <= 0) {
			return;
		}
		long used;
		if (FilePolicyService.SCENE_COURSE.equals(scene)) {
			used = Optional.ofNullable(getBaseMapper().selectTotalSizeByOrigin(ORIGIN_COURSE)).orElse(0L);
		}
		else {
			String userId = SecurityContextUtils.getUserId();
			if (StringUtils.isBlank(userId) || AppConsts.ANONYMOUS_USER_ID.equals(userId)) {
				// 匿名答题没有稳定身份，容量由项目配额兜底
				return;
			}
			used = Optional.ofNullable(getBaseMapper().selectTotalSizeByCreateBy(userId)).orElse(0L);
		}
		if (exceedsQuota(used, size, quota)) {
			throw new ErrorCodeException(ErrorCode.FileStorageQuotaExceeded);
		}
	}

	/** 落位：显式目录优先；有业务归属的进业务归档；个人上传进自己的「我的文件」；其余进系统抽屉 */
	private String resolveFolderId(String folderId, String origin, String bizType, String bizId, String bizName) {
		if (StringUtils.isNotBlank(folderId)) {
			return resolveFolderId(folderId, origin);
		}
		if (StringUtils.isNotBlank(bizId) && StringUtils.isNotBlank(bizType)) {
			String parent = fileCatalogService.folderIdFor(origin);
			return fileCatalogService.bizFolderId(bizType, bizId, parent, bizName);
		}
		if (ORIGIN_PERSONAL.equals(origin)) {
			String userId = SecurityContextUtils.getUserId();
			// 学员没有个人空间：他们上传的都属于答卷，走「考试附件」；
			// 只有老师/管理员需要放不属于任何考试的临时资料。
			if (StringUtils.isBlank(userId) || !canHavePersonalSpace()) {
				return fileCatalogService.folderIdFor(ORIGIN_IMPORTED);
			}
			String personal = fileCatalogService.personalFolderId(userId);
			if (personal != null) {
				return personal;
			}
		}
		return resolveFolderId(folderId, origin);
	}

	/**
	 * 交卷后把该答卷的附件归位到场次子目录：答卷/<试卷>/<场次>。 上传时前端还不知道场次（答题过程中），所以只能在这里补一次；场次为空就留在试卷目录下。
	 */
	@Override
	@CacheEvict(cacheNames = "fileCache", allEntries = true)
	public void fileAnswerAttachmentsToSession(String answerId, String projectId, String sessionId) {
		if (StringUtils.isBlank(answerId) || StringUtils.isBlank(projectId)) {
			return;
		}
		List<File> attachments = list(Wrappers.<File>lambdaQuery()
			.eq(File::getAnswerId, answerId)
			.eq(File::getStorageType, StorageTypeEnum.ANSWER_ATTACHMENT.getType()));
		if (attachments.isEmpty()) {
			return;
		}
		String sessionName = sessionNameOf(sessionId);
		String parentId;
		if (StringUtils.isBlank(sessionId) || StringUtils.isBlank(sessionName)) {
			parentId = fileCatalogService.projectFolderId(ORIGIN_ANSWER, projectId, projectNameOf(projectId));
		}
		else {
			String answerRoot = fileCatalogService.projectFolderId(ORIGIN_ANSWER, projectId, projectNameOf(projectId));
			parentId = fileCatalogService.bizFolderId("session", sessionId, answerRoot, sessionName);
		}
		if (StringUtils.isBlank(parentId)) {
			return;
		}
		List<String> ids = attachments.stream().map(File::getId).toList();
		getBaseMapper().update(null,
				Wrappers.<File>lambdaUpdate().in(File::getId, ids).set(File::getFolderId, parentId));
		log.debug("[file-upload] 答卷附件归位场次 answerId={} sessionId={} folderId={} files={}", answerId, sessionId, parentId,
				ids.size());
	}

	private String sessionNameOf(String sessionId) {
		if (StringUtils.isBlank(sessionId)) {
			return null;
		}
		cn.surveyking.server.domain.model.ProjectSession session = projectSessionMapper.selectById(sessionId);
		return session == null ? null : session.getName();
	}

	/** 个人空间只对老师/管理员开放：学员的「我的文件」已下线，他们交的东西都挂在答卷上 */
	private boolean canHavePersonalSpace() {
		return SecurityContextUtils.isAdmin() || SecurityContextUtils.hasAuthority(FilePermissionEvaluator.FILE_MANAGE)
				|| SecurityContextUtils.hasAuthority("ROLE_teacher");
	}

	/** 业务归档类型：答题上传归 answer，其余看 ownerType；普通上传没有业务归属 */
	private String bizTypeOf(UploadFileRequest request, String origin) {
		if (Boolean.TRUE.equals(request.getPublicUpload())) {
			return "answer";
		}
		String ownerType = request.getOwnerType();
		if ("repo".equals(ownerType) || "project".equals(ownerType) || ORIGIN_COURSE.equals(ownerType)) {
			return ownerType;
		}
		return null;
	}

	private String bizIdOf(UploadFileRequest request, String origin, String ownerProjectId) {
		if (Boolean.TRUE.equals(request.getPublicUpload())) {
			return request.getProjectId();
		}
		String ownerType = request.getOwnerType();
		if ("repo".equals(ownerType) || "project".equals(ownerType) || ORIGIN_COURSE.equals(ownerType)) {
			return request.getOwnerId();
		}
		return ownerProjectId;
	}

	/** 业务目录显示名：题库/试卷取实体名，课程实体落地前用 id 兜底 */
	private String bizNameOf(String bizType, String bizId) {
		if (bizId == null || bizType == null) {
			return null;
		}
		return switch (bizType) {
			case "project", "answer" -> projectNameOf(bizId);
			case "repo" -> repoNameOf(bizId);
			default -> null;
		};
	}

	private String repoNameOf(String repoId) {
		if (StringUtils.isBlank(repoId)) {
			return null;
		}
		cn.surveyking.server.domain.model.Repo repo = repoMapper.selectById(repoId);
		return repo == null ? null : repo.getName();
	}

	private String projectNameOf(String projectId) {
		if (StringUtils.isBlank(projectId)) {
			return null;
		}
		Project project = projectMapper.selectById(projectId);
		return project == null ? null : project.getName();
	}

	private String resolveFolderId(String folderId, String origin) {
		String target = StringUtils.trimToNull(folderId);
		if (target == null) {
			return fileCatalogService.folderIdFor(origin);
		}
		FileFolder folder = fileFolderMapper.selectById(target);
		if (folder == null) {
			throw new ErrorCodeException(ErrorCode.FileNotExists);
		}
		if (!isWritableFolder(folder)) {
			throw new AccessDeniedException("无权限上传到该目录");
		}
		return target;
	}

	private String resolveOrigin(UploadFileRequest request, SurveySchema uploadSchema) {
		if (Boolean.TRUE.equals(request.getPublicUpload())) {
			return uploadSchema != null && SurveySchema.QuestionType.Barcode.equals(uploadSchema.getType())
					? ORIGIN_QUESTION : ORIGIN_ANSWER;
		}
		if (ORIGIN_COURSE.equals(request.getOwnerType())) {
			return ORIGIN_COURSE;
		}
		if ("project".equals(request.getOwnerType()) || "repo".equals(request.getOwnerType())) {
			return ORIGIN_PROJECT;
		}
		return Boolean.TRUE.equals(request.getPublicRead()) ? ORIGIN_LOGO : ORIGIN_PERSONAL;
	}

	private String sanitizeBasePath(String basePath) {
		if (StringUtils.isBlank(basePath)) {
			return null;
		}
		if (basePath.length() > 256 || basePath.startsWith("/") || basePath.startsWith("\\")) {
			throw new ErrorCodeException(FileUploadError);
		}
		return Arrays.stream(basePath.replace('\\', '/').split("/", -1))
			.map(this::safePathSegment)
			.collect(java.util.stream.Collectors.joining(java.io.File.separator));
	}

	private String safePathSegment(String value) {
		if (StringUtils.isBlank(value) || !value.matches("[a-zA-Z0-9_-]{1,128}")) {
			throw new ErrorCodeException(FileUploadError);
		}
		return value;
	}

	private SurveySchema.Attribute getUploadAttribute(SurveySchema schema) {
		if (!CollectionUtils.isEmpty(schema.getChildren()) && schema.getChildren().get(0).getAttribute() != null) {
			return schema.getChildren().get(0).getAttribute();
		}
		return Optional.ofNullable(schema.getAttribute()).orElseGet(SurveySchema.Attribute::new);
	}

	private long toBytes(Double questionLimitMb, long defaultLimitMb) {
		double limitMb = questionLimitMb != null && questionLimitMb > 0 ? Math.min(questionLimitMb, defaultLimitMb)
				: defaultLimitMb;
		return Math.max(1L, (long) (limitMb * 1024 * 1024));
	}

	private void assertProjectStorageQuota(String projectId, long newFileSize) {
		long quota = megabytesToBytes(storageProperties.getMaxProjectStorageMb());
		Long currentSize = getBaseMapper().selectTotalSizeByProjectId(projectId);
		if (exceedsQuota(Optional.ofNullable(currentSize).orElse(0L), newFileSize, quota)) {
			throw new ErrorCodeException(ErrorCode.FileStorageQuotaExceeded);
		}
		long totalQuota = megabytesToBytes(storageProperties.getMaxTotalPublicStorageMb());
		Long totalSize = getBaseMapper().selectTotalPublicSize();
		if (exceedsQuota(Optional.ofNullable(totalSize).orElse(0L), newFileSize, totalQuota)) {
			throw new ErrorCodeException(ErrorCode.FileStorageQuotaExceeded);
		}
	}

	private boolean exceedsQuota(long currentSize, long newFileSize, long quota) {
		return quota > 0 && (newFileSize > quota || currentSize > quota - newFileSize);
	}

	private long megabytesToBytes(long megabytes) {
		if (megabytes <= 0) {
			return 0;
		}
		try {
			return Math.multiplyExact(megabytes, 1024L * 1024L);
		}
		catch (ArithmeticException e) {
			return Long.MAX_VALUE;
		}
	}

	private void assertPublicUploadRate(String projectId) {
		long now = System.currentTimeMillis();
		HttpServletRequest httpRequest = ContextHelper.getCurrentHttpRequest();
		String remoteAddress = httpRequest == null ? "unknown" : IPUtils.getClientIpAddress(httpRequest);
		if (!acquireRateLimit("client:" + remoteAddress, storageProperties.getMaxPublicUploadsPerMinute(), now)
				|| !acquireRateLimit("project:" + projectId, storageProperties.getMaxPublicUploadsPerProjectPerMinute(),
						now)) {
			throw new ErrorCodeException(ErrorCode.FileUploadRateExceeded);
		}
	}

	private boolean acquireRateLimit(String key, int limit, long now) {
		if (limit <= 0) {
			return true;
		}
		return publicUploadRateWindows.get(key, ignored -> new UploadRateWindow(now)).tryAcquire(limit, now);
	}

	private MultipartFile sanitizeImage(MultipartFile uploadFile, String originalName) {
		try (InputStream inputStream = uploadFile.getInputStream()) {
			String ext = StringUtils.substringAfterLast(originalName, ".").toLowerCase(java.util.Locale.ROOT);
			String format = ext.equals("jpg") ? "jpeg" : ext;
			if (!Arrays.asList("jpeg", "png", "gif", "bmp", "wbmp").contains(format)) {
				throw new ErrorCodeException(FileUploadError);
			}

			assertImageDimensions(uploadFile, format);
			if ("gif".equals(format)) {

				return uploadFile;
			}
			long originalBytes = uploadFile.getSize();
			cn.surveyking.server.domain.dto.SystemInfo.FilePolicy.ImagePolicy imagePolicy = effectiveImagePolicy();
			if (Boolean.FALSE.equals(imagePolicy.getEnabled()) || Boolean.TRUE.equals(imagePolicy.getKeepOriginal())) {
				return uploadFile;
			}
			int skipBelowKb = imagePolicy.getSkipBelowKb() == null ? 0 : imagePolicy.getSkipBelowKb();
			if (skipBelowKb > 0 && originalBytes < skipBelowKb * 1024L) {
				return uploadFile;
			}
			BufferedImage image = ImageIO.read(inputStream);
			if (image == null) {
				throw new ErrorCodeException(FileUploadError);
			}
			int originalWidth = image.getWidth();
			int originalHeight = image.getHeight();
			int maxImageWidth = imagePolicy.getMaxWidth() != null && imagePolicy.getMaxWidth() > 0
					? imagePolicy.getMaxWidth()
					: storageProperties.getMaxImageWidth();
			if (maxImageWidth > 0 && originalWidth > maxImageWidth) {

				image = scaleToWidth(image, maxImageWidth);
			}

			String targetFormat = "jpeg".equals(format) ? "jpeg" : "png";
			ByteArrayOutputStream output = new ByteArrayOutputStream();
			if (!writeImage(image, targetFormat, output)) {
				throw new ErrorCodeException(FileUploadError);
			}
			byte[] compressed = output.toByteArray();
			if ("jpeg".equals(format) && image.getWidth() == originalWidth && compressed.length >= originalBytes) {
				return uploadFile;
			}
			String outContentType = "jpeg".equals(targetFormat) ? "image/jpeg" : "image/png";
			log.debug("图片压缩：{} {}x{}/{} → {}x{}/{}", originalName, originalWidth, originalHeight, originalBytes,
					image.getWidth(), image.getHeight(), compressed.length);
			return new ByteArrayMultipartFile(uploadFile.getName(), originalName, outContentType, compressed);
		}
		catch (IOException e) {
			throw new ErrorCodeException(FileUploadError);
		}
	}

	/** 等比缩放到指定宽度，高度按比例四舍五入（至少 1 像素）；返回 缩放后的新图（原图不改） */
	private BufferedImage scaleToWidth(BufferedImage source, int targetWidth) {
		int sourceWidth = source.getWidth();
		int sourceHeight = source.getHeight();
		int targetHeight = Math.max(1, (int) Math.round(sourceHeight * (double) targetWidth / sourceWidth));
		int imageType = source.getColorModel().hasAlpha() ? BufferedImage.TYPE_INT_ARGB : BufferedImage.TYPE_INT_RGB;
		BufferedImage scaled = new BufferedImage(targetWidth, targetHeight, imageType);
		Graphics2D graphics = scaled.createGraphics();
		try {
			graphics.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BILINEAR);
			graphics.setRenderingHint(RenderingHints.KEY_RENDERING, RenderingHints.VALUE_RENDER_QUALITY);
			graphics.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON);
			graphics.drawImage(source, 0, 0, targetWidth, targetHeight, null);
		}
		finally {
			graphics.dispose();
		}
		return scaled;
	}

	/**
	 * 按目标格式重新编码图片：jpeg 走 ImageWriter 的显式质量参数，png 交给 ImageIO 默认的无损压缩（透明通道保留）；返回 false 表示当前
	 * JDK 没有该格式的 writer
	 */
	private boolean writeImage(BufferedImage image, String format, ByteArrayOutputStream output) {
		if (!"jpeg".equals(format)) {
			try {
				return ImageIO.write(image, format, output);
			}
			catch (IOException e) {
				throw new ErrorCodeException(FileUploadError);
			}
		}

		BufferedImage opaque = image.getColorModel().hasAlpha() ? flattenAlpha(image) : image;
		ImageWriter writer = ImageIO.getImageWritersByFormatName("jpeg").next();
		ImageWriteParam param = writer.getDefaultWriteParam();
		if (param.canWriteCompressed()) {
			param.setCompressionMode(ImageWriteParam.MODE_EXPLICIT);
			param.setCompressionQuality(imageQuality());
		}
		try (ImageOutputStream imageOutput = ImageIO.createImageOutputStream(output)) {
			writer.setOutput(imageOutput);
			writer.write(null, new IIOImage(opaque, null, null), param);
			return true;
		}
		catch (IOException e) {
			throw new ErrorCodeException(FileUploadError);
		}
		finally {
			writer.dispose();
		}
	}

	/** 把带透明通道的图画到白底 RGB 画布上（JPEG 没有透明概念，透明区变白而不是变黑） */
	private BufferedImage flattenAlpha(BufferedImage source) {
		BufferedImage flattened = new BufferedImage(source.getWidth(), source.getHeight(), BufferedImage.TYPE_INT_RGB);
		Graphics2D graphics = flattened.createGraphics();
		try {
			graphics.setColor(java.awt.Color.WHITE);
			graphics.fillRect(0, 0, source.getWidth(), source.getHeight());
			graphics.drawImage(source, 0, 0, null);
		}
		finally {
			graphics.dispose();
		}
		return flattened;
	}

	/** 读取图片压缩策略配置，读取失败或未配置时回落到默认策略 */
	private cn.surveyking.server.domain.dto.SystemInfo.FilePolicy.ImagePolicy effectiveImagePolicy() {
		try {
			cn.surveyking.server.domain.dto.SystemInfo.FilePolicy policy = filePolicyService.getPolicy();
			if (policy != null && policy.getImagePolicy() != null) {
				return policy.getImagePolicy();
			}
		}
		catch (RuntimeException ex) {
			log.debug("读取图片处理策略失败，沿用默认配置", ex);
		}
		cn.surveyking.server.domain.dto.SystemInfo.FilePolicy.ImagePolicy fallback = new cn.surveyking.server.domain.dto.SystemInfo.FilePolicy.ImagePolicy();
		fallback.setEnabled(true);
		fallback.setMaxWidth(storageProperties.getMaxImageWidth() > 0 ? storageProperties.getMaxImageWidth() : 1920);
		fallback.setQuality((double) DEFAULT_IMAGE_QUALITY);
		fallback.setSkipBelowKb(0);
		fallback.setKeepOriginal(false);
		return fallback;
	}

	/** 读取配置里的 JPEG 质量，优先采用图片策略配置 */
	private float imageQuality() {
		cn.surveyking.server.domain.dto.SystemInfo.FilePolicy.ImagePolicy imagePolicy = effectiveImagePolicy();
		if (imagePolicy.getQuality() != null && imagePolicy.getQuality() > 0 && imagePolicy.getQuality() <= 1.0) {
			return imagePolicy.getQuality().floatValue();
		}
		float quality = storageProperties.getImageQuality();
		return quality > 0f && quality <= 1f ? quality : DEFAULT_IMAGE_QUALITY;
	}

	private void assertImageDimensions(MultipartFile uploadFile) {
		assertImageDimensions(uploadFile, null);
	}

	private void assertImageDimensions(MultipartFile uploadFile, String expectedFormat) {
		try (InputStream inputStream = uploadFile.getInputStream();
				ImageInputStream imageInputStream = ImageIO.createImageInputStream(inputStream)) {
			if (imageInputStream == null) {
				throw new ErrorCodeException(FileUploadError);
			}
			Iterator<ImageReader> readers = ImageIO.getImageReaders(imageInputStream);
			if (!readers.hasNext()) {
				throw new ErrorCodeException(FileUploadError);
			}
			ImageReader reader = readers.next();
			try {
				if (expectedFormat != null && !reader.getFormatName().equalsIgnoreCase(expectedFormat)) {
					throw new ErrorCodeException(FileUploadError);
				}
				reader.setInput(imageInputStream, true, true);
				int width = reader.getWidth(0);
				int height = reader.getHeight(0);
				if (width <= 0 || height <= 0) {
					throw new ErrorCodeException(FileUploadError);
				}
				long pixels = Math.multiplyExact((long) width, (long) height);
				if (pixels <= 0 || pixels > storageProperties.getMaxImagePixels()) {
					throw new ErrorCodeException(FileUploadError);
				}
			}
			finally {
				reader.dispose();
			}
		}
		catch (ArithmeticException | IOException e) {
			throw new ErrorCodeException(FileUploadError);
		}
	}

	@Override
	public List<FileView> listFiles(FileQuery query) {
		List<String> ids = normalizeIds(query.getIds());
		var wrapper = Wrappers.<File>lambdaQuery().eq(query.getType() != null, File::getStorageType, query.getType());
		if (!ids.isEmpty()) {
			wrapper.in(File::getId, ids);
		}
		if (!SecurityContextUtils.hasAuthority(FilePermissionEvaluator.FILE_MANAGE)) {
			wrapper.eq(File::getCreateBy, SecurityContextUtils.getUserId());
		}
		List<File> files = list(wrapper);
		if (StringUtils.isNotBlank(query.getProjectId())) {
			files.removeIf(file -> StringUtils.isNotBlank(file.getProjectId())
					&& !query.getProjectId().equals(file.getProjectId()));
		}
		if (StringUtils.isNotBlank(query.getQuestionId())) {
			files.removeIf(file -> StringUtils.isNotBlank(file.getQuestionId())
					&& !query.getQuestionId().equals(file.getQuestionId()));
		}
		Map<String, File> filesById = files.stream()
			.collect(java.util.stream.Collectors.toMap(File::getId, file -> file));
		List<FileView> result = fileViewMapper.toView(files);
		result.forEach(view -> {
			File file = filesById.get(view.getId());
			view.setQuestionId(
					StringUtils.isNotBlank(file.getQuestionId()) ? file.getQuestionId() : query.getQuestionId());
		});
		return result;
	}

	@Override
	@CacheEvict(cacheNames = "fileCache", allEntries = true)
	public FileView archiveExport(String originalName, java.io.InputStream content, long size, String projectId) {
		String safeName = validateOriginalFilename(originalName);
		String fileName = getFileNameByStrategy(safeName);
		String fileId = IdWorker.getIdStr();
		UploadFileRequest request = new UploadFileRequest();
		request.setFileType(AppConsts.FileType.EXPORT);
		request.setOwnerType("project");
		request.setOwnerId(projectId);
		String filePath = getFilePathByStrategy(request, fileId, fileName);
		String platform = storageProperties.getDefaultPlatform();
		try {
			storageService.uploadFile(platform, content, filePath);
		}
		catch (Exception e) {
			storageService.deleteFile(platform, filePath);
			throw new ErrorCodeException(FileUploadError);
		}
		File file = new File();
		file.setId(fileId);
		file.setStorageType(AppConsts.FileType.EXPORT);
		file.setOriginalName(safeName);
		file.setFileName(fileName);
		file.setFilePath(filePath);
		file.setMimeType(resolveMediaType(safeName).toString());
		file.setStoragePlatform(platform);
		file.setOrigin("export");
		file.setFolderId(resolveFolderId(null, "export"));
		file.setVisibility(0);
		file.setShared(0);
		file.setFileSize(size);
		file.setProjectId(projectId);
		save(file);
		if (StringUtils.isNotBlank(projectId)) {
			fileRefService.bind(fileId, "project", projectId, null);
		}
		return fileViewMapper.toView(file);
	}

	@Override
	@CacheEvict(cacheNames = "fileCache", allEntries = true)
	public void syncFileQuestionRefs(String ownerType, String ownerId, SurveySchema survey) {
		if (survey == null || StringUtils.isBlank(ownerId)) {
			return;
		}
		java.util.List<SurveySchema> fileQuestions = new ArrayList<>();
		collectFileQuestions(survey, fileQuestions);
		java.util.List<String> bound = new ArrayList<>();
		String userId = SecurityContextUtils.getUserId();
		boolean canManage = SecurityContextUtils.hasAuthority(FilePermissionEvaluator.FILE_MANAGE);
		for (SurveySchema question : fileQuestions) {
			SurveySchema.Attribute attribute = question.getAttribute();
			if (attribute == null || CollectionUtils.isEmpty(attribute.getFileIds())) {
				continue;
			}
			for (String fileId : attribute.getFileIds()) {
				if (StringUtils.isBlank(fileId)) {
					continue;
				}
				File file = getById(fileId);
				if (file == null || !filePermissionEvaluator.canRead(file)) {
					continue;
				}
				fileRefService.bind(fileId, ownerType, ownerId, question.getId());
				if (canManage || Objects.equals(file.getCreateBy(), userId)
						|| Objects.equals(file.getVisibility(), 1)) {
					bound.add(fileId);
				}
			}
		}
		if (bound.isEmpty()) {
			return;
		}
		java.util.List<String> ids = bound.stream().distinct().toList();
		getBaseMapper().update(null,
				Wrappers.<File>lambdaUpdate().in(File::getId, ids).set(File::getVisibility, 1).set(File::getShared, 1));
	}

	private void collectFileQuestions(SurveySchema schema, List<SurveySchema> out) {
		if (schema == null) {
			return;
		}
		if (SurveySchema.QuestionType.File.equals(schema.getType())) {
			out.add(schema);
		}
		if (schema.getChildren() != null) {
			schema.getChildren().forEach(child -> collectFileQuestions(child, out));
		}
	}

	@Override
	public boolean canRead(String fileId) {
		if (StringUtils.isBlank(fileId)) {
			throw new ErrorCodeException(ErrorCode.FileNotExists);
		}
		File file = getById(fileId);
		if (file == null) {
			throw new ErrorCodeException(ErrorCode.FileNotExists);
		}
		return filePermissionEvaluator.canRead(file);
	}

	@Override
	public PaginationResponse<FileView> listPage(FileQuery query) {
		boolean adminScope = "admin".equals(query.getScope());
		if (adminScope && !SecurityContextUtils.hasAuthority(FilePermissionEvaluator.FILE_MANAGE)) {
			throw new AccessDeniedException("无权限查看全站文件");
		}
		if (adminScope && fileIngestService != null) {
			fileIngestService.syncRemoteIfNeeded(false);
		}
		boolean trash = Boolean.TRUE.equals(query.getTrash());
		if (trash && !SecurityContextUtils.hasAuthority("file:restore")) {
			throw new AccessDeniedException("无权限查看回收站");
		}
		int size = Math.min(Math.max(query.getPageSize(), 1), storageProperties.getMaxPageSize());
		int current = Math.max(query.getCurrent(), 1);
		var page = new com.baomidou.mybatisplus.extension.plugins.pagination.Page<File>(current, size);
		String keyword = StringUtils.trimToNull(query.getKeyword());
		String reqFolderId = StringUtils.trimToNull(query.getFolderId());
		if (!trash && reqFolderId != null && !adminScope && fileFolderService != null
				&& !fileFolderService.canReadFolder(reqFolderId)) {
			throw new AccessDeniedException("无权限访问该目录");
		}
		if (!trash && reqFolderId == null && keyword == null && Boolean.TRUE.equals(query.getDirectOnly())) {
			PaginationResponse<FileView> empty = new PaginationResponse<>(0L, Collections.emptyList());
			empty.setCurrent(current);
			empty.setPageSize(size);
			return empty;
		}
		var wrapper = pageWrapper(query, !adminScope, false);
		if (trash) {
			if (!adminScope) {
				wrapper.eq(File::getCreateBy, SecurityContextUtils.getUserId());
			}
			var trashed = getBaseMapper().selectTrashedPage(page, adminScope ? null : SecurityContextUtils.getUserId(),
					keyword, parseTrashBound(query.getDeletedFrom(), false),
					parseTrashBound(query.getDeletedTo(), true));
			List<FileView> trashedViews = fileViewMapper.toView(trashed.getRecords());
			fillRefCount(trashedViews);
			fillAnswerOwner(trashedViews);
			PaginationResponse<FileView> trashedResponse = new PaginationResponse<>(trashed.getTotal(), trashedViews);
			trashedResponse.setCurrent((int) trashed.getCurrent());
			trashedResponse.setPageSize((int) trashed.getSize());
			return trashedResponse;
		}
		if (reqFolderId == null && keyword == null) {
			wrapper.isNull(File::getFolderId);
		}
		if (keyword != null && !Boolean.FALSE.equals(query.getExcludeManaged())) {
			wrapper.and(w -> w.isNull(File::getOrigin).or().notIn(File::getOrigin, MANAGED_ORIGINS));
		}
		PaginationResponse<FileView> response = querySortedPage(wrapper, query, page, current, size);
		fillRefCount(response.getList());
		fillAnswerOwner(response.getList());
		return response;
	}

	/** 我上传过的文件：学员据此回看自己交过的答卷附件；只查 create_by=本人，不越权 */
	@Override
	public List<FileView> myUploads(FileQuery query) {
		String userId = SecurityContextUtils.getUserId();
		if (StringUtils.isBlank(userId)) {
			return java.util.Collections.emptyList();
		}
		String keyword = StringUtils.trimToNull(query == null ? null : query.getKeyword());
		var wrapper = Wrappers.<File>lambdaQuery()
			.eq(File::getDeleted, false)
			.eq(File::getCreateBy, userId)
			.eq(query != null && query.getType() != null, File::getStorageType, query == null ? null : query.getType())
			.like(keyword != null, File::getOriginalName, keyword)
			.orderByDesc(File::getCreateAt);
		List<File> files = list(wrapper.last("limit " + storageProperties.getMaxPageSize()));
		List<FileView> views = fileViewMapper.toView(files);
		fillRefCount(views);
		fillAnswerOwner(views);
		return views;
	}

	/**
	 * 文件选择器：既能挑「全站公开」的文件，也能挑「我自己上传」的文件（含我的文件空间）， 否则老师把自己传的私有资料挂到题目/课程上时根本选不到。
	 */
	public PaginationResponse<FileView> pickerPage(FileQuery query) {
		int size = Math.min(Math.max(query.getPageSize(), 1), storageProperties.getMaxPageSize());
		int current = Math.max(query.getCurrent(), 1);
		var page = new com.baomidou.mybatisplus.extension.plugins.pagination.Page<File>(current, size);
		String userId = SecurityContextUtils.getUserId();
		boolean canManage = SecurityContextUtils.hasAuthority(FilePermissionEvaluator.FILE_MANAGE);
		String currentFolderId = StringUtils.trimToNull(query.getFolderId());
		String keyword = StringUtils.trimToNull(query.getKeyword());
		if (currentFolderId != null && !canManage && fileFolderService != null
				&& !fileFolderService.canReadFolder(currentFolderId)) {
			throw new AccessDeniedException("无权限访问该目录");
		}
		if (currentFolderId == null && keyword == null && Boolean.TRUE.equals(query.getDirectOnly())) {
			PaginationResponse<FileView> empty = new PaginationResponse<>(0L, Collections.emptyList());
			empty.setCurrent(current);
			empty.setPageSize(size);
			return empty;
		}
		var wrapper = pageWrapper(query, false, true);
		if (currentFolderId == null && keyword == null) {
			wrapper.isNull(File::getFolderId);
		}
		if (keyword != null && !Boolean.FALSE.equals(query.getExcludeManaged())) {
			wrapper.and(w -> w.isNull(File::getOrigin).or().notIn(File::getOrigin, MANAGED_ORIGINS));
		}
		wrapper.eq(File::getDeleted, false);
		if (Boolean.TRUE.equals(query.getPublicOnly())) {
			wrapper.eq(File::getVisibility, 1);
		}
		else if (!canManage) {
			wrapper.and(w -> w.eq(File::getVisibility, 1)
				.or(StringUtils.isNotBlank(userId), mine -> mine.eq(File::getCreateBy, userId)));
		}
		PaginationResponse<FileView> response = querySortedPage(wrapper, query, page, current, size);
		fillRefCount(response.getList());
		return response;
	}

	private PaginationResponse<FileView> querySortedPage(
			com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper<File> wrapper,
			FileQuery query,
			com.baomidou.mybatisplus.extension.plugins.pagination.Page<File> page,
			int current,
			int size) {
		String sortField = StringUtils.defaultIfBlank(query.getSortField(), "createAt").trim();
		boolean asc = "asc".equalsIgnoreCase(query.getSortOrder());
		if ("name".equalsIgnoreCase(sortField)) {
			long total = getBaseMapper().selectCount(wrapper);
			if (total > 0 && total <= MAX_NATURAL_SORT_SIZE) {
				List<File> all = getBaseMapper().selectList(wrapper);
				java.util.Comparator<String> cmp = cn.surveyking.server.core.uitls.ChineseNaturalComparator.INSTANCE;
				all.sort((a, b) -> {
					int r = cmp.compare(a.getOriginalName(), b.getOriginalName());
					return asc ? r : -r;
				});
				int from = Math.min((current - 1) * size, all.size());
				int to = Math.min(from + size, all.size());
				List<FileView> views = fileViewMapper.toView(all.subList(from, to));
				PaginationResponse<FileView> response = new PaginationResponse<>(total, views);
				response.setCurrent(current);
				response.setPageSize(size);
				return response;
			}
			if (asc) {
				wrapper.orderByAsc(File::getOriginalName);
			}
			else {
				wrapper.orderByDesc(File::getOriginalName);
			}
		}
		else if ("size".equalsIgnoreCase(sortField)) {
			if (asc) {
				wrapper.orderByAsc(File::getFileSize);
			}
			else {
				wrapper.orderByDesc(File::getFileSize);
			}
			wrapper.orderByDesc(File::getCreateAt);
		}
		else {
			if (asc) {
				wrapper.orderByAsc(File::getCreateAt);
			}
			else {
				wrapper.orderByDesc(File::getCreateAt);
			}
		}
		var result = getBaseMapper().selectPage(page, wrapper);
		List<FileView> views = fileViewMapper.toView(result.getRecords());
		PaginationResponse<FileView> response = new PaginationResponse<>(result.getTotal(), views);
		response.setCurrent((int) result.getCurrent());
		response.setPageSize((int) result.getSize());
		return response;
	}

	private String resolvePersonalFolderIdQuietly(String userId) {
		try {
			return fileCatalogService.personalFolderId(userId);
		}
		catch (Exception ignored) {
			return null;
		}
	}

	private com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper<File> pageWrapper(FileQuery query,
			boolean mineOnly, boolean containsKeyword) {
		var wrapper = Wrappers.<File>lambdaQuery().eq(query.getType() != null, File::getStorageType, query.getType());
		String folderId = StringUtils.trimToNull(query.getFolderId());
		if (folderId != null) {
			String userId = SecurityContextUtils.getUserId();
			String personalId = StringUtils.isNotBlank(userId) && fileCatalogService != null
					&& !Boolean.TRUE.equals(query.getTrash()) ? resolvePersonalFolderIdQuietly(userId) : null;
			if (personalId != null && personalId.equals(folderId)) {
				wrapper.and(w -> w.eq(File::getFolderId, folderId)
						.or(legacy -> legacy.isNull(File::getFolderId)
								.eq(File::getCreateBy, userId)
								.and(o -> o.isNull(File::getOrigin).or().eq(File::getOrigin, ORIGIN_PERSONAL))));
			}
			else {
				wrapper.eq(File::getFolderId, folderId);
			}
		}
		if (mineOnly) {
			wrapper.eq(File::getCreateBy, SecurityContextUtils.getUserId());
		}
		String keyword = StringUtils.trimToNull(query.getKeyword());
		if (keyword != null) {
			wrapper.like(File::getOriginalName, keyword);
		}
		applyKindFilter(wrapper, query.getKind());
		return wrapper;
	}

	private void applyKindFilter(com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper<File> wrapper,
			String rawKind) {
		String trimmed = StringUtils.trimToNull(rawKind);
		if (trimmed == null) {
			return;
		}
		List<String> kinds = Arrays.stream(trimmed.split(","))
			.map(s -> s.trim().toLowerCase())
			.filter(s -> !s.isEmpty())
			.distinct()
			.collect(java.util.stream.Collectors.toList());
		if (kinds.isEmpty()) {
			return;
		}
		wrapper.and(w -> {
			boolean first = true;
			for (String kind : kinds) {
				java.util.function.Consumer<com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper<File>> clause = kindClause(
						kind);
				if (clause == null) {
					continue;
				}
				if (first) {
					clause.accept(w);
					first = false;
				}
				else {
					w.or(clause);
				}
			}
			if (first) {
				w.apply("1 = 1");
			}
		});
	}

	private java.util.function.Consumer<com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper<File>> kindClause(
			String kind) {
		switch (kind) {
			case "image":
				return c -> c.likeRight(File::getMimeType, "image/")
					.or(e -> applyExtMatch(e, "jpg", "jpeg", "png", "gif", "webp", "bmp", "svg", "ico"));
			case "doc":
				return c -> c.eq(File::getMimeType, "application/pdf")
					.or()
					.like(File::getMimeType, "word")
					.or()
					.like(File::getMimeType, "opendocument.text")
					.or(e -> applyExtMatch(e, "pdf", "doc", "docx", "wps"));
			case "sheet":
				return c -> c.like(File::getMimeType, "excel")
					.or()
					.like(File::getMimeType, "spreadsheet")
					.or(e -> applyExtMatch(e, "xls", "xlsx", "csv"));
			case "slide":
				return c -> c.like(File::getMimeType, "presentation")
					.or()
					.like(File::getMimeType, "powerpoint")
					.or(e -> applyExtMatch(e, "ppt", "pptx"));
			case "archive":
				return c -> c.like(File::getMimeType, "zip")
					.or()
					.like(File::getMimeType, "compressed")
					.or()
					.like(File::getMimeType, "gzip")
					.or(e -> applyExtMatch(e, "zip", "rar", "7z", "tar", "gz"));
			case "video":
				return c -> c.likeRight(File::getMimeType, "video/")
					.or(e -> applyExtMatch(e, "mp4", "mov", "mkv", "avi", "webm", "flv", "m4v", "wmv"));
			case "media":
				return c -> c.likeRight(File::getMimeType, "audio/")
					.or()
					.likeRight(File::getMimeType, "video/")
					.or(e -> applyExtMatch(e, "mp3", "wav", "ogg", "m4a", "flac", "aac", "mp4", "webm", "mov", "avi",
							"mkv"));
			case "text":
				return c -> c.likeRight(File::getMimeType, "text/")
					.or()
					.like(File::getMimeType, "json")
					.or()
					.like(File::getMimeType, "xml")
					.or(e -> applyExtMatch(e, "txt", "md", "json", "xml", "yaml", "yml", "log"));
			default:
				return null;
		}
	}

	private void applyExtMatch(com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper<File> wrapper,
			String... exts) {
		for (int i = 0; i < exts.length; i++) {
			if (i > 0) {
				wrapper.or();
			}
			wrapper.likeLeft(File::getOriginalName, "." + exts[i]);
		}
	}

	@Override
	@CacheEvict(cacheNames = "fileCache", allEntries = true)
	public void moveToFolder(Collection<String> fileIds, String folderId) {
		if (CollectionUtils.isEmpty(fileIds)) {
			return;
		}
		List<String> ids = fileIds.stream().filter(StringUtils::isNotBlank).map(String::trim).distinct().toList();
		if (ids.isEmpty()) {
			return;
		}
		if (ids.size() > storageProperties.getMaxListIds()) {
			throw new ErrorCodeException(ErrorCode.FileReferenceInvalid);
		}
		String targetFolderId = StringUtils.trimToNull(folderId);
		if (targetFolderId != null) {
			FileFolder folder = fileFolderMapper.selectById(targetFolderId);
			if (folder == null) {
				throw new ErrorCodeException(ErrorCode.FileNotExists);
			}
			if (!isWritableFolder(folder)) {
				throw new AccessDeniedException("无权限移动到该目录");
			}
		}
		var updateWrapper = Wrappers.<File>lambdaUpdate().in(File::getId, ids).set(File::getFolderId, targetFolderId);
		if (!SecurityContextUtils.hasAuthority(FilePermissionEvaluator.FILE_MANAGE)) {
			updateWrapper.eq(File::getCreateBy, SecurityContextUtils.getUserId());
		}
		getBaseMapper().update(null, updateWrapper);
	}

	@Override
	@CacheEvict(cacheNames = "fileCache", allEntries = true)
	public void validateAndBindAnswerFiles(String projectId, String answerId, SurveySchema survey,
			LinkedHashMap<String, Object> answer, LinkedHashMap<String, Object> previousAnswer) {
		if (survey == null || answer == null || StringUtils.isBlank(projectId) || StringUtils.isBlank(answerId)) {
			return;
		}
		SchemaHelper.flatSurveySchema(survey)
			.stream()
			.filter(schema -> SurveySchema.QuestionType.Upload.equals(schema.getType())
					|| SurveySchema.QuestionType.Signature.equals(schema.getType()))
			.forEach(schema -> validateAndBindQuestionFiles(projectId, answerId, schema, answer, previousAnswer));
		SchemaHelper.flatSurveySchema(survey)
			.stream()
			.filter(schema -> SurveySchema.QuestionType.RichText.equals(schema.getType()))
			.forEach(schema -> bindRichTextAnswerFiles(answerId, schema, answer.get(schema.getId())));
		java.util.List<SurveySchema> fileQuestions = new ArrayList<>();
		collectFileQuestions(survey, fileQuestions);
		fileQuestions.stream()
			.filter(schema -> schema.getAttribute() != null && "upload".equals(schema.getAttribute().getAnswerMode()))
			.forEach(schema -> validateAndBindQuestionFiles(projectId, answerId, schema, answer, previousAnswer));
	}

	private void bindRichTextAnswerFiles(String answerId, SurveySchema schema, Object value) {
		Set<String> fileIds = new LinkedHashSet<>();
		collectPreviewIds(value, fileIds);
		if (fileIds.isEmpty()) {
			return;
		}
		for (File file : listByIds(fileIds)) {
			if (!Objects.equals(file.getStorageType(), StorageTypeEnum.QUESTION_IMAGE.getType())
					|| !Objects.equals(file.getQuestionId(), schema.getId())) {
				continue;
			}
			fileRefService.bind(file.getId(), "answer", answerId, schema.getId());
		}
	}

	private void collectPreviewIds(Object value, Set<String> fileIds) {
		if (value instanceof CharSequence text) {
			java.util.regex.Matcher matcher = PREVIEW_PATTERN.matcher(text);
			while (matcher.find()) {
				fileIds.add(matcher.group(1));
			}
			return;
		}
		if (value instanceof Map<?, ?> map) {
			map.values().forEach(item -> collectPreviewIds(item, fileIds));
			return;
		}
		if (value instanceof Collection<?> items) {
			items.forEach(item -> collectPreviewIds(item, fileIds));
		}
	}

	private void validateAndBindQuestionFiles(String projectId, String answerId, SurveySchema schema,
			LinkedHashMap<String, Object> answer, LinkedHashMap<String, Object> previousAnswer) {
		List<String> fileIds = extractFileIds(answer.get(schema.getId()));
		if (fileIds.isEmpty()) {
			return;
		}
		int maxFileCount = Optional.ofNullable(getUploadAttribute(schema).getMaxFileCount())
			.filter(count -> count > 0)
			.orElse(DEFAULT_MAX_FILE_COUNT);
		if (fileIds.size() > maxFileCount) {
			throw new ErrorCodeException(ErrorCode.FileReferenceInvalid);
		}
		Set<String> distinctIds = new LinkedHashSet<>(fileIds);
		List<File> files = listByIds(distinctIds);
		if (files.size() != distinctIds.size()) {
			throw new ErrorCodeException(ErrorCode.FileReferenceInvalid);
		}
		Set<String> previousIds = new HashSet<>(
				extractFileIds(previousAnswer == null ? null : previousAnswer.get(schema.getId())));
		for (File file : files) {
			boolean currentContext = projectId.equals(file.getProjectId())
					&& schema.getId().equals(file.getQuestionId());
			boolean migratableLegacyFile = StringUtils.isBlank(file.getProjectId())
					&& StringUtils.isBlank(file.getQuestionId()) && previousIds.contains(file.getId());
			if ((!currentContext && !migratableLegacyFile)
					|| !Objects.equals(file.getStorageType(), StorageTypeEnum.ANSWER_ATTACHMENT.getType())
					|| (StringUtils.isNotBlank(file.getAnswerId()) && !answerId.equals(file.getAnswerId()))) {
				throw new ErrorCodeException(ErrorCode.FileReferenceInvalid);
			}
			File update = new File().setProjectId(projectId).setQuestionId(schema.getId()).setAnswerId(answerId);
			boolean updated = update(update,
					Wrappers.<File>lambdaUpdate()
						.eq(File::getId, file.getId())
						.and(wrapper -> wrapper.isNull(File::getAnswerId).or().eq(File::getAnswerId, answerId)));
			if (!updated) {
				throw new ErrorCodeException(ErrorCode.FileReferenceInvalid);
			}
		}
	}

	private List<String> extractFileIds(Object questionValue) {
		if (!(questionValue instanceof Map)) {
			return Collections.emptyList();
		}
		List<String> result = new ArrayList<>();
		((Map<?, ?>) questionValue).values().forEach(value -> {
			if (value instanceof Collection) {
				((Collection<?>) value).stream().filter(Objects::nonNull).map(Object::toString).forEach(result::add);
			}
			else if (value != null) {
				result.add(value.toString());
			}
		});
		return result;
	}

	@Override
	@SneakyThrows
	public ResponseEntity<Resource> loadFile(FileQuery query) {
		File file = getFileByQuery(query);
		return buildFileResponse(query, file);
	}

	@Override
	public void assertPublicReadable(String fileId) {
		assertCanRead(getFileByQuery(new FileQuery(fileId)));
	}

	@Override
	@SneakyThrows
	public ResponseEntity<Resource> loadPublicFile(FileQuery query) {
		File file = getFileByQuery(query);
		assertCanRead(file);
		return buildFileResponse(query, file);
	}

	@Override
	@SneakyThrows
	public ResponseEntity<Resource> loadUserFile(FileQuery query) {
		File file = getFileByQuery(query);
		assertCanRead(file);
		return buildFileResponse(query, file);
	}

	private File getFileByQuery(FileQuery query) {
		if (query == null || StringUtils.isBlank(query.getId())) {
			throw new ErrorCodeException(ErrorCode.FileNotExists);
		}
		String fileId = query.getId();
		if (fileId.contains("@")) {
			fileId = fileId.substring(0, fileId.lastIndexOf("@"));
		}
		File file = getById(fileId);
		if (file == null) {
			log.error("未找到对应的文件 {}", fileId);
			throw new ErrorCodeException(ErrorCode.FileNotExists);
		}
		return file;
	}

	private void assertCurrentUserOwnsFile(File file) {
		if (Objects.equals(file.getCreateBy(), SecurityContextUtils.getUserId())) {
			return;
		}
		throw new AccessDeniedException("无权限删除该文件");
	}

	private java.util.Optional<String> resolveExternalDownloadUrl(File file, int expireSeconds) {
		if (externalStorageExtensionsProvider == null) {
			return java.util.Optional.empty();
		}
		java.util.List<cn.surveyking.server.core.extension.FileExternalStorageExtension> exts = externalStorageExtensionsProvider
			.getIfAvailable();
		if (exts == null || exts.isEmpty()) {
			return java.util.Optional.empty();
		}
		for (cn.surveyking.server.core.extension.FileExternalStorageExtension ext : exts) {
			java.util.Optional<String> url = ext.resolveDownloadUrl(file.getId(), file.getOrigin(),
					file.getStoragePlatform(), file.getFilePath(), expireSeconds);
			if (url.isPresent()) {
				return url;
			}
		}
		return java.util.Optional.empty();
	}

	private boolean shouldSkipPhysicalDelete(File file) {
		if (file != null && ("mount".equals(file.getOrigin()) || "external".equals(file.getOrigin()))) {
			return true;
		}
		if (externalStorageExtensionsProvider == null) {
			return false;
		}
		java.util.List<cn.surveyking.server.core.extension.FileExternalStorageExtension> exts = externalStorageExtensionsProvider
			.getIfAvailable();
		if (exts == null || exts.isEmpty()) {
			return false;
		}
		for (cn.surveyking.server.core.extension.FileExternalStorageExtension ext : exts) {
			if (ext.shouldSkipPhysicalDelete(file.getId(), file.getOrigin(), file.getStoragePlatform())) {
				return true;
			}
		}
		return false;
	}

	private boolean isExternalReadOnlyFolder(FileFolder folder) {
		if (folder != null && "oss_mount".equals(folder.getBizType())) {
			return true;
		}
		if (externalStorageExtensionsProvider == null) {
			return false;
		}
		java.util.List<cn.surveyking.server.core.extension.FileExternalStorageExtension> exts = externalStorageExtensionsProvider
			.getIfAvailable();
		if (exts == null || exts.isEmpty()) {
			return false;
		}
		for (cn.surveyking.server.core.extension.FileExternalStorageExtension ext : exts) {
			if (ext.isReadOnlyFolder(folder.getId(), folder.getBizType(), folder.getBizId())) {
				return true;
			}
		}
		return false;
	}

	private void assertCanRead(File file) {
		if (filePermissionEvaluator.canRead(file)) {
			return;
		}
		throw new AccessDeniedException("无权限访问该文件");
	}

	private List<String> normalizeIds(List<String> rawIds) {
		if (CollectionUtils.isEmpty(rawIds)) {
			return Collections.emptyList();
		}
		List<String> ids = rawIds.stream().filter(StringUtils::isNotBlank).map(String::trim).distinct().toList();
		if (ids.size() > storageProperties.getMaxListIds()) {
			throw new ErrorCodeException(ErrorCode.FileReferenceInvalid);
		}
		return ids;
	}

	private ResponseEntity<Resource> buildFileResponse(FileQuery query, File file) {
		HttpHeaders headers = new HttpHeaders();
		if (query.getHeaders() != null) {
			headers.putAll(query.getHeaders());
		}
		headers.set("X-Content-Type-Options", "nosniff");
		boolean safeInline = query.getDispositionType() == AppConsts.DispositionTypeEnum.inline && isSafeInline(file);
		String ext = StringUtils.substringAfterLast(StringUtils.defaultString(file.getOriginalName()), ".")
			.toLowerCase(Locale.ROOT);
		if (safeInline) {
			String csp = "pdf".equals(ext) ? "default-src 'none'; object-src 'self'; frame-ancestors 'self'"
					: "default-src 'none'; img-src 'self' data:; media-src 'self'; style-src 'none'; script-src 'none'; sandbox";
			headers.set("Content-Security-Policy", csp);
		}
		MediaType responseMediaType = safeInline ? resolveMediaType(file.getOriginalName())
				: MediaType.APPLICATION_OCTET_STREAM;
		String contentDisposition = safeInline
				? HTTPUtils.getContentDispositionValue(file.getOriginalName(),
						AppConsts.DispositionTypeEnum.inline.name())
				: HTTPUtils.getContentDispositionValue(file.getOriginalName());
		boolean thumb = query.getId().contains("@");
		if (!thumb) {
			java.util.Optional<String> externalUrl = resolveExternalDownloadUrl(file, 300);
			if (externalUrl.isPresent()) {
				return ResponseEntity.status(HttpStatus.FOUND)
					.location(java.net.URI.create(externalUrl.get()))
					.header(HttpHeaders.CACHE_CONTROL, "private, no-store")
					.build();
			}
		}
		String filePath = thumb ? file.getThumbFilePath() : file.getFilePath();
		if (StringUtils.isBlank(filePath)) {
			throw new ErrorCodeException(ErrorCode.FileNotExists);
		}

		long fileSize = !thumb && file.getFileSize() != null && file.getFileSize() > 0 ? file.getFileSize() : -1L;
		String rangeHeader = currentRangeHeader();
		if (fileSize > 0) {
			headers.set(HttpHeaders.ACCEPT_RANGES, "bytes");
		}
		if (fileSize > 0 && StringUtils.isNotBlank(rangeHeader)) {
			String presigned = storageService.presignedDownloadUrl(platformOf(file), filePath, 300);
			if (StringUtils.isNotBlank(presigned)) {
				return ResponseEntity.status(HttpStatus.FOUND)
					.location(java.net.URI.create(presigned))
					.header(HttpHeaders.CACHE_CONTROL, "private, no-store")
					.build();
			}
			List<HttpRange> ranges;
			try {
				ranges = HttpRange.parseRanges(rangeHeader);
			}
			catch (IllegalArgumentException e) {
				return ResponseEntity.status(HttpStatus.REQUESTED_RANGE_NOT_SATISFIABLE)
					.header(HttpHeaders.CONTENT_RANGE, "bytes */" + fileSize)
					.build();
			}
			if (ranges.size() == 1) {
				HttpRange range = ranges.get(0);
				long start = range.getRangeStart(fileSize);
				long end = range.getRangeEnd(fileSize);
				if (start >= fileSize || end < start) {
					return ResponseEntity.status(HttpStatus.REQUESTED_RANGE_NOT_SATISFIABLE)
						.header(HttpHeaders.CONTENT_RANGE, "bytes */" + fileSize)
						.build();
				}
				long length = end - start + 1;
				InputStream stream = openRangeStream(platformOf(file), filePath, start, length);
				return ResponseEntity.status(HttpStatus.PARTIAL_CONTENT)
					.contentType(responseMediaType)
					.headers(headers)
					.header(HttpHeaders.CONTENT_DISPOSITION, contentDisposition)
					.header(HttpHeaders.CONTENT_RANGE, "bytes " + start + "-" + end + "/" + fileSize)
					.contentLength(length)
					.body(new InputStreamResource(stream));
			}
		}

		ResponseEntity.BodyBuilder builder = ResponseEntity.ok()
			.contentType(responseMediaType)
			.headers(headers)
			.header(HttpHeaders.CONTENT_DISPOSITION, contentDisposition);
		if (fileSize > 0) {
			builder.contentLength(fileSize);
		}
		return builder.body(new InputStreamResource(storageService.downloadAsStream(platformOf(file), filePath)));
	}

	private String currentRangeHeader() {
		RequestAttributes attrs = RequestContextHolder.getRequestAttributes();
		if (attrs instanceof ServletRequestAttributes servletAttrs) {
			return servletAttrs.getRequest().getHeader(HttpHeaders.RANGE);
		}
		return null;
	}

	private InputStream openRangeStream(String platform, String filePath, long start, long length) {
		try {
			return storageService.downloadRangeAsStream(platform, filePath, start, length);
		}
		catch (IOException e) {
			throw new ErrorCodeException(ErrorCode.FileNotExists);
		}
	}

	private MediaType resolveMediaType(String originalName) {
		String ext = StringUtils.substringAfterLast(StringUtils.defaultString(originalName), ".")
			.toLowerCase(Locale.ROOT);
		String extra = EXTRA_MEDIA_TYPES.get(ext);
		if (extra != null) {
			return MediaType.parseMediaType(extra);
		}
		return MediaTypeFactory.getMediaType(originalName).orElse(MediaType.APPLICATION_OCTET_STREAM);
	}

	private boolean isImageLike(String originalName) {
		if (isSupportImage(originalName)) {
			return true;
		}
		String ext = StringUtils.substringAfterLast(StringUtils.defaultString(originalName), ".")
			.toLowerCase(Locale.ROOT);
		return "svg".equals(ext) || "ico".equals(ext) || "webp".equals(ext);
	}

	private boolean isSafeInline(File file) {
		String extName = StringUtils.substringAfterLast(file.getOriginalName(), ".");
		return StringUtils.isNotBlank(extName) && SAFE_INLINE_EXTENSIONS.contains(extName.toLowerCase(Locale.ROOT));
	}

	private static final Map<String, String> TEMPLATE_WHITELIST = buildTemplateWhitelist();

	private static Map<String, String> buildTemplateWhitelist() {
		Map<String, String> templates = new LinkedHashMap<>();
		templates.put("用户导入模板", "旭日云课堂用户导入模板.xlsx");
		templates.put("学员导入模板", "学员导入模板.xlsx");
		templates.put("题库导入模板", "旭日云课堂题库导入模板.xlsx");
		templates.put("字典导入模板", "字典导入模板.xlsx");
		templates.put("白名单导入模板", "白名单导入模板.xlsx");
		templates.put("试卷导入模板", "旭日云课堂试卷导入模板.docx");
		return Collections.unmodifiableMap(templates);
	}

	@Override
	public ResponseEntity<Resource> downloadTemplate(String name) {

		String templateName = StringUtils.isBlank(name) ? null : TEMPLATE_WHITELIST.get(name.trim());
		if (StringUtils.isBlank(templateName)) {
			throw new ErrorCodeException(ErrorCode.FileNotExists);
		}
		String location = "template/" + templateName;
		ClassPathResource resource = new ClassPathResource(location);
		if (!resource.exists()) {

			log.warn("导入模板不存在: {}", location);
			throw new ErrorCodeException(ErrorCode.FileNotExists);
		}
		String downloadName = templateName;
		MediaType mediaType = templateName.toLowerCase(java.util.Locale.ROOT).endsWith(".docx")
				? MediaType.parseMediaType("application/vnd.openxmlformats-officedocument.wordprocessingml.document")
				: MediaType.parseMediaType("application/vnd.ms-excel");
		return ResponseEntity.ok()
			.header(HttpHeaders.CONTENT_DISPOSITION, HTTPUtils.getContentDispositionValue(downloadName))
			.contentType(mediaType)
			.body(resource);
	}

	private static final class UploadRateWindow {

		private long windowStart;

		private int count;

		private UploadRateWindow(long windowStart) {
			this.windowStart = windowStart;
		}

		private synchronized boolean tryAcquire(int limit, long now) {
			if (isExpired(now)) {
				windowStart = now;
				count = 0;
			}
			if (count >= limit) {
				return false;
			}
			count++;
			return true;
		}

		private synchronized boolean isExpired(long now) {
			return now - windowStart >= 60000;
		}

	}

	/** 超过这个大小就不做内容查重，避免整文件读入内存 */
	private static final long DEDUPE_MAX_BYTES = 8L * 1024 * 1024;

	private static final class ByteArrayMultipartFile implements MultipartFile {

		private final String name;

		private final String originalFilename;

		private final String contentType;

		private final byte[] content;

		private ByteArrayMultipartFile(String name, String originalFilename, String contentType, byte[] content) {
			this.name = name;
			this.originalFilename = originalFilename;
			this.contentType = contentType;
			this.content = content == null ? new byte[0] : content;
		}

		@Override
		public String getName() {
			return name;
		}

		@Override
		public String getOriginalFilename() {
			return originalFilename;
		}

		@Override
		public String getContentType() {
			return contentType;
		}

		@Override
		public boolean isEmpty() {
			return content.length == 0;
		}

		@Override
		public long getSize() {
			return content.length;
		}

		@Override
		public byte[] getBytes() {
			return content;
		}

		@Override
		public InputStream getInputStream() {
			return new ByteArrayInputStream(content);
		}

		@Override
		public void transferTo(java.io.File dest) throws IOException, IllegalStateException {
			try (FileOutputStream output = new FileOutputStream(dest)) {
				output.write(content);
			}
		}

	}

}
