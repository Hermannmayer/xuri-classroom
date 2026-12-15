// 学员课次配套题库视图 DTO。
package cn.surveyking.server.domain.dto;

import lombok.Data;

@Data
public class StudentLessonRepoView {

	private String id;

	private String name;

	private Boolean accessible;

	private String accessMode;

	private String accessTip;

}
