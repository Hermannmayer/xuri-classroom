// 班级课表主表视图 DTO。
package cn.surveyking.server.domain.dto;

import com.fasterxml.jackson.annotation.JsonFormat;
import lombok.Data;

import java.time.LocalDate;
import java.util.Date;

@Data
public class ClassScheduleView {

	private String id;

	private String classId;

	private String className;

	private String name;

	private String term;

	@JsonFormat(pattern = "yyyy-MM-dd")
	private LocalDate startDate;

	@JsonFormat(pattern = "yyyy-MM-dd")
	private LocalDate endDate;

	private String status;

	private Date publishedAt;

	private String publishedBy;

	private Integer itemCount;

	private Boolean canManage;

}
