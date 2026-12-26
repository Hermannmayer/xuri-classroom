// 题库管理/只读权限校验、题目归属检查与题库 Excel 导出辅助。
package cn.surveyking.server.impl;

import cn.surveyking.server.core.uitls.SecurityContextUtils;
import cn.surveyking.server.domain.dto.RepoRequest;
import cn.surveyking.server.domain.model.Repo;
import cn.surveyking.server.domain.model.RepoPartner;
import cn.surveyking.server.domain.model.Template;
import cn.surveyking.server.domain.model.User;
import cn.surveyking.server.mapper.RepoPartnerMapper;
import cn.surveyking.server.mapper.UserMapper;
import cn.surveyking.server.service.ClassResourceService;
import cn.surveyking.server.service.UserDeptScopeService;
import com.baomidou.mybatisplus.core.toolkit.CollectionUtils;
import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import jakarta.validation.ValidationException;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.util.StringUtils;

import java.util.Collection;
import java.util.Collections;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;

final class RepoAccessSupport {

	private RepoAccessSupport() {
	}

	static byte[] exportRepoQuestionsBytes(RepoRequest request, TemplateServiceImpl templateService,
			java.util.function.Consumer<String> assertReadable) {
		assertReadable.accept(request.getId());
		List<Template> questions = templateService.list(Wrappers.<Template>lambdaQuery()
				.eq(Template::getRepoId, request.getId())
				.in(Template::getQuestionType, RepoQuestionExcelExporter.EXPORTABLE_TYPES)
				.orderByAsc(Template::getQuestionType, Template::getCreateAt));
		if (CollectionUtils.isEmpty(questions)) {
			throw new ValidationException("题库里没有可导出的题目");
		}
		return RepoQuestionExcelExporter.export(questions);
	}

	static void assertTemplatesBelongToRepo(String repoId, Collection<String> templateIds,
			TemplateServiceImpl templateService) {
		List<String> normalizedIds = normalizeTemplateIds(templateIds);
		if (normalizedIds.isEmpty()) {
			return;
		}
		long matchedCount = templateService.count(
				Wrappers.<Template>lambdaQuery().eq(Template::getRepoId, repoId).in(Template::getId, normalizedIds));
		if (matchedCount != normalizedIds.size()) {
			throw new AccessDeniedException("模板不存在或不属于当前题库");
		}
	}

	static List<String> normalizeTemplateIds(Collection<String> templateIds) {
		if (CollectionUtils.isEmpty(templateIds)) {
			return Collections.emptyList();
		}
		if (templateIds.stream().anyMatch(id -> !StringUtils.hasText(id))) {
			throw new AccessDeniedException("模板不存在或不属于当前题库");
		}
		return templateIds.stream().distinct().collect(Collectors.toList());
	}

	static void assertManageRepo(String repoId, Function<String, Repo> getRepoOrThrow, UserMapper userMapper,
			UserDeptScopeService userDeptScopeService, RepoPartnerMapper repoPartnerMapper) {
		Repo repo = getRepoOrThrow.apply(repoId);
		if (SecurityContextUtils.isAdmin()) {
			return;
		}
		String userId = SecurityContextUtils.getUserId();
		User current = userMapper.selectById(userId);
		if (current != null && "student".equals(current.getUserType())) {
			throw new AccessDeniedException("学员没有题库管理权限");
		}
		if (Objects.equals(repo.getCreateBy(), userId)) {
			return;
		}
		Set<String> deptScope = userDeptScopeService.resolveDeptScope(userId);
		boolean canEdit = repoPartnerMapper
				.selectList(Wrappers.<RepoPartner>lambdaQuery().eq(RepoPartner::getRepoId, repoId).and(w -> {
					w.eq(RepoPartner::getUserId, userId);
					if (!deptScope.isEmpty()) {
						w.or().isNotNull(RepoPartner::getDeptId).in(RepoPartner::getDeptId, deptScope);
					}
				}))
				.stream().anyMatch(partner -> (partner.getAccessLevel() == null ? 2 : partner.getAccessLevel()) >= 2);
		if (!canEdit) {
			throw new AccessDeniedException("无权限管理该题库");
		}
	}

	static void assertReadableRepo(String repoId, Function<String, Repo> getRepoOrThrow, UserMapper userMapper,
			ClassResourceService classResourceService, UserDeptScopeService userDeptScopeService,
			RepoPartnerMapper repoPartnerMapper) {
		Repo repo = getRepoOrThrow.apply(repoId);
		String userId = SecurityContextUtils.getUserId();
		User current = userMapper.selectById(userId);
		if (current != null && "student".equals(current.getUserType())) {
			if (classResourceService.canStudentReadRepo(repoId)) {
				return;
			}
			throw new AccessDeniedException("无权限访问该题库");
		}
		if (SecurityContextUtils.isAdmin() || Objects.equals(repo.getCreateBy(), userId)
				|| Boolean.TRUE.equals(repo.getShared())) {
			return;
		}
		if (classResourceService.canStudentReadRepo(repoId)) {
			return;
		}
		Set<String> deptScope = userDeptScopeService.resolveDeptScope(userId);
		long authorized = repoPartnerMapper.selectCount(Wrappers.<RepoPartner>lambdaQuery()
				.eq(RepoPartner::getRepoId, repoId).and(w -> {
					w.eq(RepoPartner::getUserId, userId);
					if (!deptScope.isEmpty()) {
						w.or(q -> q.isNotNull(RepoPartner::getDeptId).in(RepoPartner::getDeptId, deptScope));
					}
				}));
		if (authorized > 0) {
			return;
		}
		throw new AccessDeniedException("无权限访问该题库");
	}

}
