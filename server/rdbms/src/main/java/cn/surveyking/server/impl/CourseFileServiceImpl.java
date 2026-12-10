// 课程与课次学习资料服务实现。
package cn.surveyking.server.impl;

import cn.surveyking.server.domain.dto.CourseMaterialQuery;
import cn.surveyking.server.domain.dto.CourseMaterialView;
import cn.surveyking.server.domain.dto.ScheduleItemConfig;
import cn.surveyking.server.domain.model.Course;
import cn.surveyking.server.domain.model.File;
import cn.surveyking.server.domain.model.ScheduleItem;
import cn.surveyking.server.mapper.CourseMapper;
import cn.surveyking.server.mapper.FileMapper;
import cn.surveyking.server.mapper.ScheduleItemMapper;
import cn.surveyking.server.service.CourseFileService;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import lombok.RequiredArgsConstructor;
import org.apache.commons.lang3.StringUtils;
import org.springframework.stereotype.Service;
import tools.jackson.databind.ObjectMapper;

import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class CourseFileServiceImpl implements CourseFileService {

	private final CourseMapper courseMapper;

	private final ScheduleItemMapper scheduleItemMapper;

	private final FileMapper fileMapper;

	private final ObjectMapper objectMapper;

	@Override
	public List<CourseMaterialView> listMaterials(CourseMaterialQuery query) {
		if (query == null) {
			return Collections.emptyList();
		}
		String resolvedCourseId = StringUtils.trimToNull(query.getCourseId());
		String resolvedFolderId = StringUtils.trimToNull(query.getFolderId());
		Set<String> itemFileIds = new LinkedHashSet<>();

		if (StringUtils.isNotBlank(query.getScheduleItemId())) {
			ScheduleItem item = scheduleItemMapper.selectById(query.getScheduleItemId().trim());
			if (item != null) {
				if (resolvedCourseId == null) {
					resolvedCourseId = item.getCourseId();
				}
				itemFileIds.addAll(parseFileIds(item.getConfigJson()));
			}
		}

		if (resolvedFolderId == null && resolvedCourseId != null) {
			Course course = courseMapper.selectById(resolvedCourseId);
			if (course != null) {
				resolvedFolderId = StringUtils.trimToNull(course.getFolderId());
			}
		}

		if (itemFileIds.isEmpty() && resolvedFolderId == null) {
			return Collections.emptyList();
		}

		LambdaQueryWrapper<File> wrapper = Wrappers.<File>lambdaQuery().isNull(File::getDeletedAt);
		if (!itemFileIds.isEmpty() && resolvedFolderId != null) {
			String folderId = resolvedFolderId;
			wrapper.and(w -> w.in(File::getId, itemFileIds).or().eq(File::getFolderId, folderId));
		}
		else if (!itemFileIds.isEmpty()) {
			wrapper.in(File::getId, itemFileIds);
		}
		else {
			wrapper.eq(File::getFolderId, resolvedFolderId);
		}
		if (StringUtils.isNotBlank(query.getKeyword())) {
			wrapper.like(File::getOriginalName, query.getKeyword().trim());
		}
		wrapper.orderByDesc(File::getCreateAt);

		int pageNo = Math.max(query.getPage(), 1);
		int pageSize = Math.max(query.getSize(), 1);
		Page<File> page = fileMapper.selectPage(new Page<>(pageNo, pageSize), wrapper);
		String finalCourseId = resolvedCourseId;
		return page.getRecords().stream().map(file -> toView(file, finalCourseId)).collect(Collectors.toList());
	}

	@Override
	public String buildMaterialUrl(String fileId) {
		if (StringUtils.isBlank(fileId)) {
			return null;
		}
		return "/api/public/preview/" + fileId.trim();
	}

	private List<String> parseFileIds(String configJson) {
		if (StringUtils.isBlank(configJson)) {
			return Collections.emptyList();
		}
		try {
			ScheduleItemConfig config = objectMapper.readValue(configJson, ScheduleItemConfig.class);
			if (config == null || config.getFileIds() == null) {
				return Collections.emptyList();
			}
			List<String> ids = new ArrayList<>();
			for (String id : config.getFileIds()) {
				if (StringUtils.isNotBlank(id)) {
					ids.add(id.trim());
				}
			}
			return ids;
		}
		catch (Exception ignored) {
			return Collections.emptyList();
		}
	}

	private CourseMaterialView toView(File file, String courseId) {
		CourseMaterialView view = new CourseMaterialView();
		view.setFileId(file.getId());
		view.setCourseId(courseId);
		view.setFolderId(file.getFolderId());
		view.setOriginalName(file.getOriginalName());
		view.setFileSize(file.getFileSize());
		view.setMimeType(file.getMimeType());
		view.setUrl(buildMaterialUrl(file.getId()));
		view.setCreateAt(file.getCreateAt());
		return view;
	}

}
