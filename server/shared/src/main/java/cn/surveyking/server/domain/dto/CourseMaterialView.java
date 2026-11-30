package cn.surveyking.server.domain.dto;

import lombok.Data;

import java.util.Date;

/** 课程资料对外视图：课程实体落地前没有写入方，各字段由后续课程模块填充 */
@Data
public class CourseMaterialView {

	private String fileId;

	private String courseId;

	private String folderId;

	private String originalName;

	private Long fileSize;

	private String mimeType;

	private String url;

	private Date createAt;

}
