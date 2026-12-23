package cn.surveyking.server.service;

import cn.surveyking.server.core.common.PaginationResponse;
import cn.surveyking.server.core.constant.CacheConsts;
import cn.surveyking.server.domain.dto.ProjectCategoryView;
import cn.surveyking.server.domain.dto.ProjectCopyRequest;
import cn.surveyking.server.domain.dto.ProjectQuery;
import cn.surveyking.server.domain.dto.ProjectRequest;
import cn.surveyking.server.domain.dto.ProjectSetting;
import cn.surveyking.server.domain.dto.ProjectStatusRequest;
import cn.surveyking.server.domain.dto.ProjectTreeNode;
import cn.surveyking.server.domain.dto.ProjectView;
import org.springframework.cache.annotation.CacheEvict;

import java.util.List;
import java.util.Map;





public interface ProjectService {

	PaginationResponse<ProjectView> listProject(ProjectQuery filter);

	/** 考试/问卷分类树（文件夹 + 叶子项目）；mode 为空时统计全部类型 */
	List<ProjectTreeNode> tree(String mode);

	/** 分类列表（分类名 + 该项目数），只统计当前用户可见的项目；mode 为空时统计全部类型 */
	List<ProjectCategoryView> listCategories(String mode);

	ProjectView getProject(String id);

	/** 考前预热热试卷缓存并返回耗时信息。 */
	Map<String, Object> warmupProject(String id);

	ProjectView addProject(ProjectRequest request);

	/** 复制试卷/问卷生成新草稿副本，返回新项目视图 */
	ProjectView copyProject(ProjectCopyRequest request);

	@CacheEvict(value = CacheConsts.projectCache, key = "#request.id")
	void updateProject(ProjectRequest request);

	/** 只更新发布状态（开启/关闭收集），由 project:publish 权限控制 */
	void updateProjectStatus(ProjectStatusRequest request);

	@CacheEvict(value = CacheConsts.projectCache, key = "#request.id")
	void deleteProject(ProjectRequest id);

	ProjectSetting getSetting(ProjectQuery filter);

	List<ProjectView> getDeleted(ProjectQuery query);

	void batchDestroyProject(ProjectRequest request);

	void restoreProject(ProjectRequest request);

}
