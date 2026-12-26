// 班级资源视图（考试、题库、文件）装配辅助。
package cn.surveyking.server.service;

import cn.surveyking.server.domain.dto.ClassResourceView;
import cn.surveyking.server.domain.model.ClassResource;
import cn.surveyking.server.domain.model.Dept;
import cn.surveyking.server.domain.model.File;
import cn.surveyking.server.domain.model.Project;
import cn.surveyking.server.domain.model.Repo;
import cn.surveyking.server.domain.model.User;
import cn.surveyking.server.mapper.AnswerMapper;
import cn.surveyking.server.mapper.ClassResourceMapper;
import cn.surveyking.server.mapper.DeptMapper;
import cn.surveyking.server.mapper.FileMapper;
import cn.surveyking.server.mapper.ProjectMapper;
import cn.surveyking.server.mapper.RepoMapper;
import cn.surveyking.server.mapper.UserDeptMapper;
import cn.surveyking.server.mapper.UserMapper;
import tools.jackson.databind.ObjectMapper;

import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Map;

final class ClassResourceViewHelper {

	private ClassResourceViewHelper() {
	}

	static List<ClassResourceView> toProjectViews(String classId, Dept dept, List<ClassResource> resources,
			List<String> resourceIds, Map<String, User> assigners, ProjectMapper projectMapper,
			AnswerMapper answerMapper, ObjectMapper objectMapper) {
		Map<String, Project> projects = ClassResourceSupport.loadProjects(projectMapper, resourceIds);
		Map<String, ClassResourceSupport.AnswerStat> answerStats = ClassResourceSupport
				.loadClassAnswerStats(answerMapper, classId, resourceIds);
		List<ClassResourceView> result = new ArrayList<>();
		for (ClassResource resource : resources) {
			if (resource == null) {
				continue;
			}
			Project project = projects.get(resource.getResourceId());
			ClassResourceView view = baseView(classId, dept, resource, assigners, objectMapper);
			if (project != null) {
				view.setResourceName(project.getName());
				view.setResourceMode(project.getMode());
			}
			Long gs = ClassResourceSupport.globalStart(project);
			Long ge = ClassResourceSupport.globalEnd(project);
			view.setGlobalStartAt(gs == null ? null : new Date(gs));
			view.setGlobalEndAt(ge == null ? null : new Date(ge));
			ClassResourceSupport.AnswerStat stat = answerStats.get(resource.getResourceId());
			view.setAnswerCount(stat == null ? 0L : stat.count);
			view.setAvgScore(stat == null ? null : stat.average());
			view.setEffectiveStatus(ClassResourceSupport.effectiveStatus(resource, project));
			result.add(view);
		}
		return result;
	}

	static List<ClassResourceView> toRepoViews(String classId, Dept dept, List<ClassResource> resources,
			List<String> resourceIds, Map<String, User> assigners, RepoMapper repoMapper,
			AnswerMapper answerMapper, ObjectMapper objectMapper) {
		Map<String, Repo> repos = ClassResourceSupport.loadRepos(repoMapper, resourceIds);
		Map<String, ClassResourceSupport.AnswerStat> answerStats = ClassResourceSupport
				.loadRepoAnswerStats(answerMapper, classId, resourceIds);
		List<ClassResourceView> result = new ArrayList<>();
		for (ClassResource resource : resources) {
			if (resource == null) {
				continue;
			}
			Repo repo = repos.get(resource.getResourceId());
			ClassResourceView view = baseView(classId, dept, resource, assigners, objectMapper);
			if (repo != null) {
				view.setResourceName(repo.getName());
				view.setResourceMode(ClassResourceSupport.toProjectMode(repo.getMode()));
			}
			view.setGlobalStartAt(repo == null ? null : repo.getOpenStartAt());
			view.setGlobalEndAt(repo == null ? null : repo.getOpenEndAt());
			ClassResourceSupport.AnswerStat stat = answerStats.get(resource.getResourceId());
			view.setAnswerCount(stat == null ? 0L : stat.count);
			view.setAvgScore(stat == null ? null : stat.average());
			view.setEffectiveStatus(ClassResourceSupport.effectiveStatusForRepo(resource, repo));
			result.add(view);
		}
		return result;
	}

	static List<ClassResourceView> toFileViews(String classId, Dept dept, List<ClassResource> resources,
			List<String> resourceIds, Map<String, User> assigners, FileMapper fileMapper,
			ObjectMapper objectMapper) {
		Map<String, File> files = ClassResourceSupport.loadFiles(fileMapper, resourceIds);
		List<ClassResourceView> result = new ArrayList<>();
		for (ClassResource resource : resources) {
			if (resource == null) {
				continue;
			}
			File file = files.get(resource.getResourceId());
			ClassResourceView view = baseView(classId, dept, resource, assigners, objectMapper);
			view.setResourceName(file == null ? "文件已删除" : file.getOriginalName());
			view.setFileSize(file == null ? null : file.getFileSize());
			view.setFileMimeType(file == null ? null : file.getMimeType());
			result.add(view);
		}
		return result;
	}

	static ClassResourceView baseView(String classId, Dept dept, ClassResource resource,
			Map<String, User> assigners, ObjectMapper objectMapper) {
		ClassResourceView view = new ClassResourceView();
		view.setId(resource.getId());
		view.setClassId(classId);
		view.setClassName(dept == null ? null : dept.getName());
		view.setResourceType(resource.getResourceType());
		view.setResourceId(resource.getResourceId());
		view.setShareToken(resource.getShareToken());
		view.setSettings(ClassResourceSupport.parseSettings(objectMapper, resource.getSettings()));
		view.setStatus(resource.getStatus() == null ? 1 : resource.getStatus());
		view.setStartAt(resource.getStartAt());
		view.setEndAt(resource.getEndAt());
		view.setAssignedBy(resource.getAssignedBy());
		User assigner = assigners.get(resource.getAssignedBy());
		view.setAssignedByName(assigner == null ? null : assigner.getName());
		return view;
	}

	static List<ClassResourceView> listForStudent(String resourceType, UserMapper userMapper,
			UserDeptMapper userDeptMapper, DeptMapper deptMapper, ClassResourceMapper classResourceMapper,
			ProjectMapper projectMapper, RepoMapper repoMapper, FileMapper fileMapper, AnswerMapper answerMapper,
			ObjectMapper objectMapper, java.util.function.Function<String, String> normalizeResourceType) {
		User student = ClassResourceSupport.loadStudent(userMapper,
				cn.surveyking.server.core.uitls.SecurityContextUtils.getUserId());
		if (student == null) {
			return java.util.Collections.emptyList();
		}
		List<String> classIds = ClassResourceSupport.studentClassIds(userDeptMapper, deptMapper, student);
		if (classIds.isEmpty()) {
			return java.util.Collections.emptyList();
		}
		Map<String, Dept> classes = new java.util.LinkedHashMap<>();
		for (Dept dept : deptMapper.selectBatchIds(classIds)) {
			if (dept != null) {
				classes.put(dept.getId(), dept);
			}
		}
		if (classes.isEmpty()) {
			return java.util.Collections.emptyList();
		}
		var wrapper = com.baomidou.mybatisplus.core.toolkit.Wrappers.<ClassResource>lambdaQuery()
				.in(ClassResource::getClassId, classes.keySet()).eq(ClassResource::getStatus, 1);
		String type = org.springframework.util.StringUtils.hasText(resourceType)
				? normalizeResourceType.apply(resourceType) : null;
		if (type != null) {
			wrapper.eq(ClassResource::getResourceType, type);
		}
		List<ClassResource> rows = classResourceMapper.selectList(wrapper);
		if (rows.isEmpty()) {
			return java.util.Collections.emptyList();
		}
		Map<String, User> assigners = ClassResourceSupport.loadUsers(userMapper,
				rows.stream().map(ClassResource::getAssignedBy).filter(org.springframework.util.StringUtils::hasText)
						.distinct().collect(java.util.stream.Collectors.toList()));
		Map<String, List<ClassResource>> grouped = new java.util.LinkedHashMap<>();
		for (ClassResource row : rows) {
			if (row == null || !org.springframework.util.StringUtils.hasText(row.getClassId())) {
				continue;
			}
			grouped.computeIfAbsent(row.getClassId() + "|" + row.getResourceType(), key -> new ArrayList<>()).add(row);
		}
		List<ClassResourceView> result = new ArrayList<>();
		for (Map.Entry<String, List<ClassResource>> entry : grouped.entrySet()) {
			String[] parts = entry.getKey().split("\\|", 2);
			Dept dept = classes.get(parts[0]);
			if (dept == null) {
				continue;
			}
			List<ClassResource> part = entry.getValue();
			List<String> ids = part.stream().map(ClassResource::getResourceId)
					.filter(org.springframework.util.StringUtils::hasText).distinct()
					.collect(java.util.stream.Collectors.toList());
			if (ids.isEmpty()) {
				continue;
			}
			if (ClassResource.TYPE_REPO.equals(parts[1])) {
				result.addAll(toRepoViews(parts[0], dept, part, ids, assigners, repoMapper, answerMapper, objectMapper));
			}
			else if (ClassResource.TYPE_FILE.equals(parts[1])) {
				result.addAll(toFileViews(parts[0], dept, part, ids, assigners, fileMapper, objectMapper));
			}
			else {
				result.addAll(
						toProjectViews(parts[0], dept, part, ids, assigners, projectMapper, answerMapper, objectMapper));
			}
		}
		result.sort(java.util.Comparator
				.comparing((ClassResourceView view) -> org.springframework.util.StringUtils.hasText(view.getClassName())
						? view.getClassName() : "")
				.thenComparing(view -> view.getStartAt() == null ? 0L : view.getStartAt().getTime()));
		return result;
	}

}
