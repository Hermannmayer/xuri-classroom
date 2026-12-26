package cn.surveyking.server.impl;

import cn.surveyking.server.core.common.PaginationResponse;
import cn.surveyking.server.core.constant.AppConsts;
import cn.surveyking.server.core.constant.ErrorCode;
import cn.surveyking.server.core.constant.StorageTypeEnum;
import cn.surveyking.server.core.exception.ErrorCodeException;
import cn.surveyking.server.core.uitls.*;
import cn.surveyking.server.domain.dto.*;
import cn.surveyking.server.domain.mapper.FileViewMapper;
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
import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import com.baomidou.mybatisplus.spring.service.impl.ServiceImpl;
import com.github.benmanes.caffeine.cache.Cache;
import com.github.benmanes.caffeine.cache.Caffeine;
import lombok.RequiredArgsConstructor;
import lombok.SneakyThrows;
import lombok.extern.slf4j.Slf4j;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.cache.annotation.CacheEvict;
import org.springframework.core.io.ClassPathResource;
import org.springframework.core.io.Resource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.CollectionUtils;
import org.springframework.web.multipart.MultipartFile;

import javax.imageio.ImageIO;
import jakarta.annotation.PostConstruct;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.time.Duration;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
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
		return FileZipAndDedupeHelper.zipFiles(fileIds, this::normalizeIds, storageProperties, this::getById,
				filePermissionEvaluator, storageService, this::platformOf);
	}

	private String sha256Of(MultipartFile uploadFile) {
		return FileZipAndDedupeHelper.sha256Of(uploadFile, DEDUPE_MAX_BYTES);
	}

	private FileView reuseSameContent(UploadFileRequest request, String hash) {
		return FileZipAndDedupeHelper.reuseSameContent(this, request, hash, q -> getOne(q), fileRefService,
				eventPublisher, fileViewMapper);
	}

	private static String uniqueEntryName(String originalName, Set<String> used) {
		return FileZipAndDedupeHelper.uniqueEntryName(originalName, used);
	}

	/** 存储占用：总量、按来源、按目录前 20（只统计未删除文件） */
	@Override
	public StorageStatView storageStat() {
		return FileTrashAndStatHelper.storageStat(getBaseMapper(), storageProperties, filePolicyService, ORIGIN_COURSE);
	}

	private static long numberOf(Object raw) {
		return FileTrashAndStatHelper.numberOf(raw);
	}

	private static String stringOf(Object raw) {
		return FileTrashAndStatHelper.stringOf(raw);
	}

	private static String originLabel(String origin) {
		return FileTrashAndStatHelper.originLabel(origin);
	}

	@Override
	@CacheEvict(cacheNames = "fileCache", allEntries = true)
	public void restore(String fileId) {
		FileTrashAndStatHelper.restore(fileId, getBaseMapper(), this::assertTrashAccess);
	}

	@Override
	@CacheEvict(cacheNames = "fileCache", allEntries = true)
	public Map<String, Integer> restoreAll(Collection<String> fileIds) {
		return FileTrashAndStatHelper.restoreAll(fileIds, this::batchTrashIds, this::restore);
	}

	@Override
	@CacheEvict(cacheNames = "fileCache", allEntries = true)
	public void purgeFromTrash(String fileId) {
		FileTrashAndStatHelper.purgeFromTrash(fileId, getBaseMapper(), this::assertTrashAccess,
				this::assertNoActiveRefs, this::purgeRow);
	}

	@Override
	@CacheEvict(cacheNames = "fileCache", allEntries = true)
	public Map<String, Integer> purgeAllFromTrash(Collection<String> fileIds) {
		return FileTrashAndStatHelper.purgeAllFromTrash(fileIds, this::batchTrashIds, this::purgeFromTrash);
	}

	@Override
	public int purgeExpiredTrash() {
		return FileTrashAndStatHelper.purgeExpiredTrash(getBaseMapper(), storageProperties, MAX_TRASH_ROUNDS,
				TRASH_BATCH, this::assertNoActiveRefs, this::purgeRow);
	}

	@Override
	public FileShareView createShare(String fileId, Integer days, Integer maxDownloads) {
		return FileShareHelper.createShare(fileId, days, maxDownloads, MAX_SHARE_EXPIRE_DAYS, SHARE_URL_PREFIX,
				storageProperties, fileShareMapper, this::getById, this::assertCurrentUserOwnsFileOrManager,
				this::newShareToken);
	}

	@Override
	public List<FileShareView> listShares(String fileId) {
		return FileShareHelper.listShares(fileId, SHARE_URL_PREFIX, fileShareMapper, this::getById,
				this::assertCurrentUserOwnsFileOrManager);
	}

	private FileShareView toShareView(FileShare share) {
		return FileShareHelper.toShareView(share, SHARE_URL_PREFIX);
	}

	@Override
	public void revokeShare(String shareId) {
		FileShareHelper.revokeShare(shareId, fileShareMapper, this::getById, this::assertCurrentUserOwnsFileOrManager);
	}

	@Override
	@SneakyThrows
	public ResponseEntity<Resource> loadSharedFile(String token) {
		return FileShareHelper.loadSharedFile(token, fileShareMapper, this::getById, this::buildFileResponse);
	}

	@Override
	@CacheEvict(cacheNames = "fileCache", allEntries = true)
	public void deleteByOwner(String ownerType, String ownerId) {
		FileOwnerRefHelper.deleteByOwner(ownerType, ownerId, getBaseMapper(), fileRefService, this::trashBatch);
	}

	@Override
	@CacheEvict(cacheNames = "fileCache", allEntries = true)
	public void deleteByAnswers(Collection<String> answerIds) {
		FileOwnerRefHelper.deleteByAnswers(answerIds, getBaseMapper(), this::trashBatch);
	}

	@Override
	@CacheEvict(cacheNames = "fileCache", allEntries = true)
	public void purgeProjectFiles(String projectId) {
		FileOwnerRefHelper.purgeProjectFiles(projectId, getBaseMapper(), this::trashBatch);
	}

	@Override
	@CacheEvict(cacheNames = "fileCache", allEntries = true)
	public void purgeFile(String fileId) {
		FileOwnerRefHelper.purgeFile(fileId, ORIGIN_MANAGED, this::getById, fileRefService, this::purgeRow);
	}

	@Override
	public void syncOwnerRefs(String ownerType, String ownerId, String html) {
		fileRefService.syncHtml(ownerType, ownerId, html);
	}

	@Override
	@CacheEvict(cacheNames = "fileCache", allEntries = true)
	public void replaceOwnerRefs(String ownerType, String ownerId, String html) {
		FileOwnerRefHelper.replaceOwnerRefs(ownerType, ownerId, html, getBaseMapper(), fileRefService,
				this::trashBatch);
	}

	private void softDelete(String fileId) {
		FileOwnerRefHelper.softDelete(fileId, getBaseMapper());
	}

	/**
	 * 彻底删除前校验活跃引用（考试/题库/答卷/班级资料），有引用则拦截并列出引用来源
	 * @param file 待彻底删除的文件
	 * @throws ValidationException 存在活跃引用时
	 */
	private void assertNoActiveRefs(File file) {
		FileRefAndFolderHelper.assertNoActiveRefs(file, fileRefService, classResourceMapper);
	}

	private void purgeRow(File file) {
		FileRefAndFolderHelper.purgeRow(file, getBaseMapper(), fileRefService, fileShareMapper, storageService,
				this::shouldSkipPhysicalDelete, this::platformOf);
	}

	private void trashBatch(List<File> files) {
		FileRefAndFolderHelper.trashBatch(files, ORIGIN_MANAGED, this::softDelete);
	}

	private List<String> batchTrashIds(Collection<String> fileIds) {
		return FileRefAndFolderHelper.batchTrashIds(fileIds, storageProperties);
	}

	private Date parseTrashBound(String text, boolean upper) {
		return FileRefAndFolderHelper.parseTrashBound(text, upper, TRASH_TIME_FORMAT, TRASH_ZONE);
	}

	private void deleteUnreferencedBlobs(List<String> paths, Set<String> referenced, String platform) {
		FileRefAndFolderHelper.deleteUnreferencedBlobs(paths, referenced, platform, storageService);
	}

	private boolean isWritableFolder(FileFolder folder) {
		return FileRefAndFolderHelper.isWritableFolder(folder, fileFolderMapper, this::isExternalReadOnlyFolder,
				classService);
	}

	private boolean canManageClassFolder(String classId) {
		return FileRefAndFolderHelper.canManageClassFolder(classId, classService);
	}

	private void fillRefCount(List<FileView> views) {
		FileRefAndFolderHelper.fillRefCount(views, getBaseMapper());
	}

	private void fillAnswerOwner(List<FileView> views) {
		FileRefAndFolderHelper.fillAnswerOwner(views, answerMapper, ANONYMOUS_ANSWERER);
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
		return FileUploadExecHelper.doUpload(this, request, uploadExecHost(), PUBLIC_UPLOAD_TYPES, projectService,
				surveyService, storageProperties, storageService, anonymousIdentityServiceProvider, this::save,
				fileRefService, eventPublisher, fileViewMapper);
	}

	private FileUploadExecHelper.Host uploadExecHost() {
		FileServiceImpl self = this;
		return new FileUploadExecHelper.Host() {
			public String validateOriginalFilename(String n) { return self.validateOriginalFilename(n); }
			public SurveySchema findUploadSchema(SurveySchema r, String q) { return self.findUploadSchema(r, q); }
			public void validateUploadOwnerAndVisibility(UploadFileRequest r) { self.validateUploadOwnerAndVisibility(r); }
			public void assertUploadAllowed(UploadFileRequest r, SurveySchema s, String o, String e) { self.assertUploadAllowed(r, s, o, e); }
			public void validateMagicBytes(MultipartFile f, String e) { self.validateMagicBytes(f, e); }
			public void assertUploadSize(UploadFileRequest r, SurveySchema s, long sz) { self.assertUploadSize(r, s, sz); }
			public void assertPolicyQuota(UploadFileRequest r, SurveySchema s, long sz) { self.assertPolicyQuota(r, s, sz); }
			public void assertPublicUploadRate(String p) { self.assertPublicUploadRate(p); }
			public void assertProjectStorageQuota(String p, long sz) { self.assertProjectStorageQuota(p, sz); }
			public boolean isSupportImage(String o) { return self.isSupportImage(o); }
			public MultipartFile sanitizeImage(MultipartFile f, String o) { return self.sanitizeImage(f, o); }
			public String sha256Of(MultipartFile f) { return self.sha256Of(f); }
			public FileView reuseSameContent(UploadFileRequest r, String h) { return self.reuseSameContent(r, h); }
			public String getFileNameByStrategy(String o) { return self.getFileNameByStrategy(o); }
			public String buildPublicFilePath(UploadFileRequest r, String id, String f) { return self.buildPublicFilePath(r, id, f); }
			public String getFilePathByStrategy(UploadFileRequest r, String id, String f) { return self.getFilePathByStrategy(r, id, f); }
			public String resolveOrigin(UploadFileRequest r, SurveySchema s) { return self.resolveOrigin(r, s); }
			public boolean applyAnonymousUploadOwner(File f) { return self.applyAnonymousUploadOwner(f); }
			public String bizTypeOf(UploadFileRequest r, String o) { return self.bizTypeOf(r, o); }
			public String bizIdOf(UploadFileRequest r, String o, String p) { return self.bizIdOf(r, o, p); }
			public String bizNameOf(String t, String id) { return self.bizNameOf(t, id); }
			public String resolveFolderId(String f, String o, String t, String id, String n) { return self.resolveFolderId(f, o, t, id, n); }
		};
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

	private String getFileNameByStrategy(String originalName) {
		return FilePathAndAccessHelper.getFileNameByStrategy(storageProperties, seq, originalName);
	}

	private String getFilePathByStrategy(UploadFileRequest request, String fileId, String fileName) {
		return FilePathAndAccessHelper.getFilePathByStrategy(storageProperties, request, fileId, fileName);
	}

	private String buildPublicFilePath(UploadFileRequest request, String fileId, String fileName) {
		return String.join(java.io.File.separator, "public", safePathSegment(request.getProjectId()),
				safePathSegment(request.getQuestionId()), fileId, fileName);
	}

	private String validateOriginalFilename(String originalName) {
		return FilePathAndAccessHelper.validateOriginalFilename(originalName);
	}

	private SurveySchema findUploadSchema(SurveySchema root, String questionId) {
		return FilePathAndAccessHelper.findUploadSchema(root, questionId, PUBLIC_UPLOAD_TYPES);
	}

	private void validateMagicBytes(MultipartFile file, String extName) {
		FileUploadValidationHelper.validateMagicBytes(file, extName);
	}

	private void assertUploadAllowed(UploadFileRequest request, SurveySchema uploadSchema, String originalName,
			String extName) {
		assertQuestionAccepts(uploadSchema, originalName, extName);
		assertPolicyAccepts(request, uploadSchema, extName);
	}

	private void assertQuestionAccepts(SurveySchema uploadSchema, String originalName, String extName) {
		FileUploadValidationHelper.assertQuestionAccepts(uploadSchema, originalName, extName, this::getUploadAttribute,
				this::isSupportImage);
	}

	private void assertUploadSize(UploadFileRequest request, SurveySchema uploadSchema, long size) {
		FileUploadValidationHelper.assertUploadSize(request, uploadSchema, size, filePolicyService,
				this::getUploadAttribute, this::toBytes, policyScene(request, uploadSchema));
	}

	private boolean isAllowedExtension(String extName) {
		return FileUploadValidationHelper.isAllowedExtension(extName);
	}

	private void assertPolicyAccepts(UploadFileRequest request, SurveySchema uploadSchema, String extName) {
		FileUploadValidationHelper.assertPolicyAccepts(filePolicyService, policyScene(request, uploadSchema), extName);
	}

	private void validateUploadOwnerAndVisibility(UploadFileRequest request) {
		FileUploadValidationHelper.validateUploadOwnerAndVisibility(request, ORIGIN_COURSE, projectMapper, repoMapper,
				answerMapper, this::canUploadCourseFile, this::canWriteProject, this::canWriteRepo,
				this::canWriteProjectById);
	}

	private boolean canSetPublicRead(boolean isAdminOrManager) {
		return FileUploadValidationHelper.canSetPublicRead(isAdminOrManager);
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
		return FilePathAndAccessHelper.canWriteProject(project, userId, projectPartnerMapper, userDeptScopeService);
	}

	private boolean canWriteRepo(cn.surveyking.server.domain.model.Repo repo, String userId) {
		return FilePathAndAccessHelper.canWriteRepo(repo, userId, repoPartnerMapper, userDeptScopeService);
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
		FileUploadMetaHelper.assertPolicyQuota(policyScene(request, uploadSchema), size, filePolicyService,
				getBaseMapper(), ORIGIN_COURSE);
	}

	private String resolveFolderId(String folderId, String origin, String bizType, String bizId, String bizName) {
		return FileUploadMetaHelper.resolveFolderId(folderId, origin, bizType, bizId, bizName, ORIGIN_PERSONAL,
				ORIGIN_IMPORTED, fileCatalogService, fileFolderMapper, this::isWritableFolder);
	}

	@Override
	@CacheEvict(cacheNames = "fileCache", allEntries = true)
	public void fileAnswerAttachmentsToSession(String answerId, String projectId, String sessionId) {
		FileUploadMetaHelper.fileAnswerAttachmentsToSession(answerId, projectId, sessionId, ORIGIN_ANSWER,
				getBaseMapper(), projectSessionMapper, projectMapper, fileCatalogService);
	}

	private String sessionNameOf(String sessionId) {
		return FileUploadMetaHelper.sessionNameOf(sessionId, projectSessionMapper);
	}

	private boolean canHavePersonalSpace() {
		return FileUploadMetaHelper.canHavePersonalSpace();
	}

	private String bizTypeOf(UploadFileRequest request, String origin) {
		return FileUploadMetaHelper.bizTypeOf(request, ORIGIN_COURSE);
	}

	private String bizIdOf(UploadFileRequest request, String origin, String ownerProjectId) {
		return FileUploadMetaHelper.bizIdOf(request, ORIGIN_COURSE, ownerProjectId);
	}

	private String bizNameOf(String bizType, String bizId) {
		return FileUploadMetaHelper.bizNameOf(bizType, bizId, projectMapper, repoMapper);
	}

	private String repoNameOf(String repoId) {
		return FileUploadMetaHelper.repoNameOf(repoId, repoMapper);
	}

	private String projectNameOf(String projectId) {
		return FileUploadMetaHelper.projectNameOf(projectId, projectMapper);
	}

	private String resolveFolderId(String folderId, String origin) {
		return FileUploadMetaHelper.resolveExplicitFolder(folderId, origin, fileCatalogService, fileFolderMapper,
				this::isWritableFolder);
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
		return FilePathAndAccessHelper.sanitizeBasePath(basePath);
	}

	private String safePathSegment(String value) {
		return FilePathAndAccessHelper.safePathSegment(value);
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
		FilePathAndAccessHelper.assertProjectStorageQuota(storageProperties, getBaseMapper(), projectId, newFileSize);
	}

	private boolean exceedsQuota(long currentSize, long newFileSize, long quota) {
		return FilePathAndAccessHelper.exceedsQuota(currentSize, newFileSize, quota);
	}

	private long megabytesToBytes(long megabytes) {
		return FilePathAndAccessHelper.megabytesToBytes(megabytes);
	}

	private void assertPublicUploadRate(String projectId) {
		long now = System.currentTimeMillis();
		FilePathAndAccessHelper.assertPublicUploadRate(storageProperties, projectId,
				(key, limit) -> acquireRateLimit(key, limit, now));
	}

	private boolean acquireRateLimit(String key, int limit, long now) {
		if (limit <= 0) {
			return true;
		}
		return publicUploadRateWindows.get(key, ignored -> new UploadRateWindow(now)).tryAcquire(limit, now);
	}

	private MultipartFile sanitizeImage(MultipartFile uploadFile, String originalName) {
		return FileImageHelper.sanitizeImage(uploadFile, originalName, storageProperties, filePolicyService);
	}

	@Override
	public List<FileView> listFiles(FileQuery query) {
		return FileArchiveAndExportHelper.listFiles(query, this::normalizeIds, getBaseMapper(), fileViewMapper);
	}

	@Override
	@CacheEvict(cacheNames = "fileCache", allEntries = true)
	public FileView archiveExport(String originalName, java.io.InputStream content, long size, String projectId) {
		return FileArchiveAndExportHelper.archiveExport(originalName, content, size, projectId,
				this::validateOriginalFilename, this::getFileNameByStrategy, this::getFilePathByStrategy,
				storageProperties, storageService, this::resolveMediaType, this::resolveFolderId, this::save,
				fileRefService, fileViewMapper);
	}

	@Override
	@CacheEvict(cacheNames = "fileCache", allEntries = true)
	public void syncFileQuestionRefs(String ownerType, String ownerId, SurveySchema survey) {
		FileArchiveAndExportHelper.syncFileQuestionRefs(ownerType, ownerId, survey, getBaseMapper(), this::getById,
				filePermissionEvaluator, fileRefService);
	}

	private void collectFileQuestions(SurveySchema schema, List<SurveySchema> out) {
		FileArchiveAndExportHelper.collectFileQuestions(schema, out);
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
		return FileQueryAndListHelper.listPage(query, getBaseMapper(), fileViewMapper, storageProperties,
				fileIngestService, fileFolderService, fileCatalogService, MANAGED_ORIGINS, ORIGIN_PERSONAL,
				this::parseTrashBound, this::fillRefCount, this::fillAnswerOwner);
	}

	@Override
	public List<FileView> myUploads(FileQuery query) {
		return FileQueryAndListHelper.myUploads(query, getBaseMapper(), fileViewMapper, storageProperties,
				this::fillRefCount, this::fillAnswerOwner);
	}

	@Override
	public PaginationResponse<FileView> pickerPage(FileQuery query) {
		return FileQueryAndListHelper.pickerPage(query, getBaseMapper(), fileViewMapper, storageProperties,
				fileFolderService, fileCatalogService, MANAGED_ORIGINS, ORIGIN_PERSONAL, this::fillRefCount);
	}

	private void applyKindFilter(com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper<File> wrapper,
			String rawKind) {
		FileQueryAndListHelper.applyKindFilter(wrapper, rawKind);
	}

	@Override
	@CacheEvict(cacheNames = "fileCache", allEntries = true)
	public void moveToFolder(Collection<String> fileIds, String folderId) {
		FileQueryAndListHelper.moveToFolder(fileIds, folderId, storageProperties, fileFolderMapper, getBaseMapper(),
				this::isWritableFolder);
	}

	@Override
	@CacheEvict(cacheNames = "fileCache", allEntries = true)
	public void validateAndBindAnswerFiles(String projectId, String answerId, SurveySchema survey,
			LinkedHashMap<String, Object> answer, LinkedHashMap<String, Object> previousAnswer) {
		FileAnswerBindHelper.validateAndBindAnswerFiles(projectId, answerId, survey, answer, previousAnswer,
				DEFAULT_MAX_FILE_COUNT, PREVIEW_PATTERN, this::getUploadAttribute, this::listByIds, this::update,
				fileRefService, this::collectFileQuestions);
	}

	private List<String> extractFileIds(Object questionValue) {
		return FileAnswerBindHelper.extractFileIds(questionValue);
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
		return FilePathAndAccessHelper.resolveExternalDownloadUrl(externalStorageExtensionsProvider, file,
				expireSeconds);
	}

	private boolean shouldSkipPhysicalDelete(File file) {
		return FilePathAndAccessHelper.shouldSkipPhysicalDelete(externalStorageExtensionsProvider, file);
	}

	private boolean isExternalReadOnlyFolder(FileFolder folder) {
		return FilePathAndAccessHelper.isExternalReadOnlyFolder(externalStorageExtensionsProvider, folder);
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
		return FileDownloadHelper.buildFileResponse(query, file, SAFE_INLINE_EXTENSIONS, EXTRA_MEDIA_TYPES,
				storageService, this::platformOf, f -> resolveExternalDownloadUrl(f, 300));
	}

	private String currentRangeHeader() {
		return FileDownloadHelper.currentRangeHeader();
	}

	private InputStream openRangeStream(String platform, String filePath, long start, long length) {
		return FileDownloadHelper.openRangeStream(storageService, platform, filePath, start, length);
	}

	private MediaType resolveMediaType(String originalName) {
		return FileDownloadHelper.resolveMediaType(originalName, EXTRA_MEDIA_TYPES);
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
		return FileDownloadHelper.isSafeInline(file, SAFE_INLINE_EXTENSIONS);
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
		private UploadRateWindow(long windowStart) { this.windowStart = windowStart; }
		private synchronized boolean tryAcquire(int limit, long now) {
			if (now - windowStart >= 60000) { windowStart = now; count = 0; }
			if (count >= limit) return false;
			count++;
			return true;
		}
	}

	/** 超过这个大小就不做内容查重，避免整文件读入内存 */
	private static final long DEDUPE_MAX_BYTES = 8L * 1024 * 1024;

}
