// 学员课次学习抽屉详情视图 DTO。
package cn.surveyking.server.domain.dto;

import lombok.Data;
import lombok.EqualsAndHashCode;

import java.util.ArrayList;
import java.util.List;

@Data
@EqualsAndHashCode(callSuper = true)
public class StudentScheduleItemDetailView extends StudentScheduleItemView {

	private String courseDescription;

	private String summary;

	private List<CourseMaterialView> materials = new ArrayList<>();

	private List<StudentLessonRepoView> repos = new ArrayList<>();

}
