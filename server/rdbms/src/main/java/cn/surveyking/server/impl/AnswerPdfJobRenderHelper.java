// PDF 批量导出任务的查询条件构造、视图装配与单格式渲染辅助。
package cn.surveyking.server.impl;

import cn.surveyking.server.core.export.AnswerConfirmSheetExporter;
import cn.surveyking.server.core.export.AnswerImageExporter;
import cn.surveyking.server.core.export.AnswerPdfExporter;
import cn.surveyking.server.domain.dto.AnswerView;
import cn.surveyking.server.domain.dto.DownloadQuery;
import cn.surveyking.server.domain.dto.ProjectView;
import cn.surveyking.server.domain.mapper.AnswerViewMapper;
import cn.surveyking.server.domain.model.Answer;
import cn.surveyking.server.domain.model.Dept;
import cn.surveyking.server.domain.model.Project;
import cn.surveyking.server.domain.model.User;
import cn.surveyking.server.mapper.AnswerMapper;
import cn.surveyking.server.mapper.DeptMapper;
import cn.surveyking.server.mapper.UserMapper;
import cn.surveyking.server.service.FileService;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import org.springframework.beans.BeanUtils;
import org.springframework.util.StringUtils;

import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

final class AnswerPdfJobRenderHelper {

	private AnswerPdfJobRenderHelper() {
	}

	static LambdaQueryWrapper<Answer> baseWrapper(AnswerPdfJobServiceImpl.ExportSpec spec) {
		return Wrappers.<Answer>lambdaQuery().eq(Answer::getProjectId, spec.getProjectId())
				.eq(StringUtils.hasText(spec.getClassId()), Answer::getClassId, spec.getClassId())
				.eq(StringUtils.hasText(spec.getSessionId()), Answer::getSessionId, spec.getSessionId())
				.apply(spec.getClassScope() != null && spec.getClassScope().isEmpty(), "1 = 0")
				.in(spec.getClassScope() != null && !spec.getClassScope().isEmpty(), Answer::getClassId,
						spec.getClassScope())
				.isNotNull(Answer::getAnswer)
				.and(wrapper -> wrapper.eq(Answer::getTempSave, 1).or().isNull(Answer::getTempSave))
				.in(spec.getIds() != null && !spec.getIds().isEmpty(), Answer::getId, spec.getIds())
				.eq(spec.getAttemptNo() != null, Answer::getAttemptNo, spec.getAttemptNo())
				.eq(StringUtils.hasText(spec.getGradeStatus()), Answer::getGradeStatus, spec.getGradeStatus())
				.ge(spec.getMinScore() != null, Answer::getExamScore, spec.getMinScore())
				.le(spec.getMaxScore() != null, Answer::getExamScore, spec.getMaxScore())
				.and(StringUtils.hasText(spec.getCreateByName()), filter -> {
					String like = answererNameLike(spec.getCreateByName());
					filter.apply("answerer_name like {0}", like).or()
							.apply("create_by in (select id from t_user where name like {0})", like);
				})
				.eq(Boolean.FALSE.equals(spec.getIncludeAnonymous()), Answer::getIsAnonymous, false)
				.gt(spec.getStartTime() != null, Answer::getCreateAt, spec.getStartTime())
				.lt(spec.getEndTime() != null, Answer::getCreateAt, spec.getEndTime());
	}

	static String answererNameLike(String keyword) {
		String text = keyword.trim().replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_");
		return "%" + text + "%";
	}

	static int countAnswers(AnswerMapper answerMapper, AnswerPdfJobServiceImpl.ExportSpec spec) {
		long total = answerMapper.selectCount(baseWrapper(spec)).longValue();
		return total > Integer.MAX_VALUE ? Integer.MAX_VALUE : (int) total;
	}

	static List<Answer> queryAnswers(AnswerMapper answerMapper, AnswerPdfJobServiceImpl.ExportSpec spec, int page,
			int pageSize) {
		LambdaQueryWrapper<Answer> wrapper = baseWrapper(spec)
				.select(Answer::getId, Answer::getProjectId, Answer::getClassId, Answer::getCreateBy,
						Answer::getAnswererName, Answer::getAnswer, Answer::getSurvey, Answer::getMetaInfo,
						Answer::getExamScore, Answer::getExamInfo, Answer::getTempSave, Answer::getAttemptNo,
						Answer::getGradeStatus, Answer::getIsAnonymous, Answer::getCreateAt)
				.orderByAsc(Answer::getCreateAt);
		return answerMapper.selectPage(new Page<>(page, pageSize), wrapper).getRecords();
	}

	static List<AnswerView> toViews(List<Answer> answers, AnswerViewMapper answerViewMapper, UserMapper userMapper) {
		List<AnswerView> views = answerViewMapper.toView(answers);
		Set<String> userIds = new HashSet<>();
		for (Answer answer : answers) {
			if (StringUtils.hasText(answer.getCreateBy())) {
				userIds.add(answer.getCreateBy());
			}
		}
		if (userIds.isEmpty()) {
			return views;
		}
		Map<String, String> names = new LinkedHashMap<>();
		List<User> users = userMapper.selectBatchIds(userIds);
		if (users != null) {
			for (User user : users) {
				if (user != null && StringUtils.hasText(user.getName())) {
					names.put(user.getId(), user.getName());
				}
			}
		}
		for (AnswerView view : views) {
			if (view != null && StringUtils.hasText(view.getCreateBy())) {
				view.setCreateByName(names.get(view.getCreateBy()));
			}
		}
		return views;
	}

	static ProjectView toProjectView(Project project) {
		ProjectView view = new ProjectView();
		BeanUtils.copyProperties(project, view);
		return view;
	}

	static String className(DeptMapper deptMapper, String classId) {
		if (!StringUtils.hasText(classId)) {
			return null;
		}
		Dept dept = deptMapper.selectById(classId);
		return dept == null ? null : dept.getName();
	}

	static byte[] renderOutput(DownloadQuery.DownloadType output, ProjectView project, AnswerView view, Answer answer,
			String className, AnswerPdfJobServiceImpl.ExportSpec spec, FileService fileService) {
		if (view != null && answer != null) {
			if (view.getExamScore() == null) {
				view.setExamScore(answer.getExamScore());
			}
			if (view.getExamInfo() == null || view.getExamInfo().getQuestionScore() == null
					|| view.getExamInfo().getQuestionScore().isEmpty()) {
				view.setExamInfo(answer.getExamInfo());
			}
			if (view.getGradeStatus() == null) {
				view.setGradeStatus(answer.getGradeStatus());
			}
			if (view.getAnswer() == null) {
				view.setAnswer(answer.getAnswer());
			}
			if (view.getSurvey() == null && answer.getSurvey() != null) {
				view.setSurvey(answer.getSurvey());
			}
		}
		AnswerPdfExporter.PdfOptions options = new AnswerPdfExporter.PdfOptions().attemptNo(answer.getAttemptNo())
				.includeAnalysis(spec.isIncludeAnalysis())
				.includeImages(true).classLabel(className)
				.imageLoader(fileId -> AnswerPdfJobStorageHelper.loadFileBytes(fileService, fileId));
		switch (output) {
			case answerSheetPdf:
				return AnswerPdfExporter.renderAnswer(project, view,
						options.style(AnswerPdfExporter.Style.ANSWER_SHEET));
			case answerImage:
				return AnswerImageExporter.renderAnswerImage(project, view, options);
			case confirmSheetPdf:
				return AnswerConfirmSheetExporter.renderConfirmSheet(project, view, className,
						new AnswerConfirmSheetExporter.ConfirmOptions().attemptNo(answer.getAttemptNo()));
			case answerPdf:
			default:
				return AnswerPdfExporter.renderAnswer(project, view,
						options.style(AnswerPdfExporter.Style.GRADE_REPORT));
		}
	}

}
