package cn.surveyking.server.domain.dto;

import lombok.Data;

/** 课程资料列表查询：课程实体落地前只作为契约存在，folderId 为空表示该课程下的全部资料 */
@Data
public class CourseMaterialQuery {

	private String courseId;

	private String scheduleItemId;

	private String folderId;

	private String keyword;

	private int page = 1;

	private int size = 20;

}
