package cn.surveyking.server.impl;

import cn.surveyking.server.core.constant.StorageTypeEnum;
import cn.surveyking.server.core.lock.DistributedLock;
import cn.surveyking.server.domain.model.Answer;
import cn.surveyking.server.domain.model.File;
import cn.surveyking.server.domain.model.FileFolder;
import cn.surveyking.server.domain.model.FileRef;
import cn.surveyking.server.domain.model.Project;
import cn.surveyking.server.domain.model.Repo;
import cn.surveyking.server.mapper.AnswerMapper;
import cn.surveyking.server.mapper.FileFolderMapper;
import cn.surveyking.server.mapper.FileMapper;
import cn.surveyking.server.mapper.FileRefMapper;
import cn.surveyking.server.mapper.ProjectMapper;
import cn.surveyking.server.mapper.RepoMapper;
import cn.surveyking.server.service.FileCatalogService;
import cn.surveyking.server.service.FileService;
import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.util.Date;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;
















@Component
@RequiredArgsConstructor
@Slf4j
public class FileOrphanCleanupService {


	private static final int BATCH = 200;


	private static final int MAX_ROUNDS = 50;

	private static final String ORIGIN_MANAGED = "managed";

	private static final String ORIGIN_COURSE = "course";


	private static final int UNBOUND_RETENTION_DAYS = 7;

	/** 导入预览上传的题目图片：用户取消导入 / 未保存时没有文件引用，保留 7 天后回收 */
	private static final int UNBOUND_IMAGE_RETENTION_DAYS = 7;

	private final FileService fileService;


	private final FileMapper fileMapper;

	private final AnswerMapper answerMapper;

	private final FileRefMapper fileRefMapper;

	private final FileFolderMapper fileFolderMapper;

	private final ProjectMapper projectMapper;

	private final RepoMapper repoMapper;

	private final FileCatalogService fileCatalogService;

	private final DistributedLock distributedLock;

	/** 自动考试目录末尾的「（短码）」，短码取业务 id 的后 6 位 */
	private static final java.util.regex.Pattern EXAM_SHORT_CODE = java.util.regex.Pattern
			.compile("（([A-Za-z0-9_-]{2,32})）\\s*$");

	/** 每天 03:47（避开 03:30 的匿名答卷清理），幂等可重跑 */
	@Scheduled(cron = "0 47 3 * * ?")
	public void purgeOrphanFiles() {
		distributedLock.tryRunWithLock("surveyking:file:orphan-cleanup", 0, () -> {
			int orphanAnswers = purgeOrphanAnswerFiles();
			int unboundUploads = purgeUnboundUploads();
			int unboundImages = purgeUnboundQuestionImages();
			int emptyFolders = purgeEmptyExamFolders();
			if (orphanAnswers + unboundUploads + unboundImages > 0) {
				log.info("[file-cleanup] 清理完成：失效答卷附件 {} 个，未绑定上传件 {} 个，未引用题目图片 {} 个", orphanAnswers,
						unboundUploads, unboundImages);
			}
			if (emptyFolders > 0) {
				log.info("[file-cleanup] 清理空考试目录 {} 个", emptyFolders);
			}
		});
	}

	/** 第四步：考试已被删、子树里又没有文件的自动目录，软删掉，避免幽灵目录堆积 */
	private int purgeEmptyExamFolders() {
		int removed = 0;
		for (FileFolder folder : fileFolderMapper.selectEmptySystemFolders()) {
			if (examFolderStillNeeded(folder)) {
				continue;
			}
			FileFolder trash = new FileFolder();
			trash.setId(folder.getId());
			trash.setDeletedAt(new Date());
			fileFolderMapper.updateById(trash);
			fileFolderMapper.deleteById(folder.getId());
			removed += 1;
		}
		if (removed > 0) {
			fileCatalogService.evictAllProjectFolders();
		}
		return removed;
	}

	/**
	 * 目录名末尾带「（短码）」，短码是业务 id 的末 6 位（FileCatalogServiceImpl#shortCode）。
	 * 认不出短码的目录一律当作「还在用」，宁可留着也不误删。
	 */
	private boolean examFolderStillNeeded(FileFolder folder) {
		if ("biz".equals(folder.getOwnerType())) {
			return bizFolderStillNeeded(folder);
		}
		String name = folder.getName();
		if (name == null) {
			return true;
		}
		java.util.regex.Matcher matcher = EXAM_SHORT_CODE.matcher(name);
		if (!matcher.find()) {
			return true;
		}
		String shortCode = matcher.group(1);
		return existsIdEndingWith(shortCode);
	}

	/** 业务归档目录：业务对象还在就保留；认不出的类型一律保留，宁可留着也不误删 */
	private boolean bizFolderStillNeeded(FileFolder folder) {
		String bizType = folder.getBizType();
		String bizId = folder.getBizId();
		if (bizType == null || bizId == null || bizId.isBlank()) {
			return true;
		}
		return switch (bizType) {
			case "project", "answer" -> projectMapper.selectById(bizId) != null;
			case "repo" -> repoMapper.selectById(bizId) != null;
			default -> true;
		};
	}

	/** 短码是 id 的末尾片段，所以用 like '%短码' 反查；命中任意一个就说明业务对象还在 */
	private boolean existsIdEndingWith(String shortCode) {
		return projectMapper.selectCount(Wrappers.<Project>lambdaQuery()
				.likeLeft(Project::getId, shortCode).last("limit 1")) > 0
				|| repoMapper.selectCount(Wrappers.<Repo>lambdaQuery()
						.likeLeft(Repo::getId, shortCode).last("limit 1")) > 0;
	}

	/** 第一步：answer_id 非空、但 t_answer 里已经没有这份答卷的文件 */
	private int purgeOrphanAnswerFiles() {
		int removed = 0;
		String cursor = null;
		for (int round = 0; round < MAX_ROUNDS; round += 1) {
			List<File> batch = nextBatch(Wrappers.<File>lambdaQuery()
					.select(File::getId, File::getAnswerId)
					.isNotNull(File::getAnswerId).ne(File::getAnswerId, "")
					.and(w -> w.isNull(File::getOrigin).or().ne(File::getOrigin, ORIGIN_MANAGED))
					.gt(cursor != null, File::getId, cursor)
					.orderByAsc(File::getId), BATCH);
			if (batch.isEmpty()) {
				break;
			}
			cursor = batch.get(batch.size() - 1).getId();
			Set<String> answerIds = batch.stream().map(File::getAnswerId).filter(id -> id != null && !id.isEmpty())
					.collect(Collectors.toCollection(HashSet::new));
			if (answerIds.isEmpty()) {
				continue;
			}
			Set<String> alive = new HashSet<>(answerMapper.selectExistingIdsIgnoreDeleted(answerIds));
			for (File file : batch) {
				if (alive.contains(file.getAnswerId())) {
					continue;
				}
				fileService.purgeFile(file.getId());
				removed += 1;
			}
		}
		return removed;
	}

	/** 第二步：答卷附件类型、从来没有绑定过答卷、且创建时间早于保留天数的文件；跳过仍被暂存草稿（tempSave=0）或业务引用的文件 */
	private int purgeUnboundUploads() {
		Date cutoff = new Date(System.currentTimeMillis() - UNBOUND_RETENTION_DAYS * 24L * 60L * 60L * 1000L);
		int removed = 0;
		String cursor = null;
		for (int round = 0; round < MAX_ROUNDS; round += 1) {
			List<File> batch = nextBatch(Wrappers.<File>lambdaQuery()
					.select(File::getId, File::getProjectId)
					.eq(File::getStorageType, StorageTypeEnum.ANSWER_ATTACHMENT.getType())
					.and(wrapper -> wrapper.isNull(File::getAnswerId).or().eq(File::getAnswerId, ""))
					.and(w -> w.isNull(File::getOrigin).or().notIn(File::getOrigin, ORIGIN_MANAGED, ORIGIN_COURSE))
					.lt(File::getCreateAt, cutoff)
					.gt(cursor != null, File::getId, cursor)
					.orderByAsc(File::getId), BATCH);
			if (batch.isEmpty()) {
				break;
			}
			cursor = batch.get(batch.size() - 1).getId();
			Set<String> ids = batch.stream().map(File::getId).collect(Collectors.toCollection(HashSet::new));
			Set<String> bound = fileRefMapper
					.selectList(Wrappers.<FileRef>lambdaQuery().select(FileRef::getFileId)
							.in(FileRef::getFileId, ids))
					.stream().map(FileRef::getFileId).filter(id -> id != null && !id.isEmpty())
					.collect(Collectors.toCollection(HashSet::new));
			for (File file : batch) {
				if (bound.contains(file.getId()) || isReferencedByDraftAnswer(file)) {
					continue;
				}
				fileService.purgeFile(file.getId());
				removed += 1;
			}
		}
		return removed;
	}

	/** 第三步：导入预览上传、但从未被项目/题库引用的题目图片（用户取消导入、只预览未保存）；跳过课程资源及已绑定项目/答卷/草稿的在用文件 */
	private int purgeUnboundQuestionImages() {
		Date cutoff = new Date(
				System.currentTimeMillis() - UNBOUND_IMAGE_RETENTION_DAYS * 24L * 60L * 60L * 1000L);
		int removed = 0;
		String cursor = null;
		for (int round = 0; round < MAX_ROUNDS; round += 1) {
			List<File> batch = nextBatch(Wrappers.<File>lambdaQuery()
					.select(File::getId, File::getProjectId)
					.eq(File::getStorageType, StorageTypeEnum.QUESTION_IMAGE.getType())
					.and(w -> w.isNull(File::getOrigin).or().notIn(File::getOrigin, ORIGIN_MANAGED, ORIGIN_COURSE))
					.and(w -> w.isNull(File::getAnswerId).or().eq(File::getAnswerId, ""))
					.and(w -> w.isNull(File::getProjectId).or().eq(File::getProjectId, ""))
					.lt(File::getCreateAt, cutoff)
					.gt(cursor != null, File::getId, cursor)
					.orderByAsc(File::getId), BATCH);
			if (batch.isEmpty()) {
				break;
			}
			cursor = batch.get(batch.size() - 1).getId();
			Set<String> ids = batch.stream().map(File::getId).collect(Collectors.toCollection(HashSet::new));
			Set<String> bound = fileRefMapper
					.selectList(Wrappers.<FileRef>lambdaQuery().select(FileRef::getFileId)
							.in(FileRef::getFileId, ids))
					.stream().map(FileRef::getFileId).filter(id -> id != null && !id.isEmpty())
					.collect(Collectors.toCollection(HashSet::new));
			for (File file : batch) {
				if (bound.contains(file.getId()) || isReferencedByDraftAnswer(file)) {
					continue;
				}
				fileService.purgeFile(file.getId());
				removed += 1;
			}
		}
		return removed;
	}

	private boolean isReferencedByDraftAnswer(File file) {
		if (file == null || file.getId() == null || file.getId().isBlank()) {
			return false;
		}
		String like = "%" + file.getId() + "%";
		return answerMapper.selectCount(Wrappers.<Answer>lambdaQuery()
				.eq(Answer::getTempSave, 0)
				.eq(file.getProjectId() != null && !file.getProjectId().isBlank(), Answer::getProjectId,
						file.getProjectId())
				.apply("(temp_answer LIKE {0} OR answer LIKE {0})", like)
				.last("limit 1")) > 0;
	}

	private List<File> nextBatch(
			com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper<File> wrapper, int limit) {
		wrapper.last("limit " + limit);
		return fileMapper.selectList(wrapper);
	}

}