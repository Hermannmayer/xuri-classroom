// 班级课表主表实体，对应 t_class_schedule 表。
package cn.surveyking.server.domain.model;

import cn.surveyking.server.core.model.BaseModel;
import com.baomidou.mybatisplus.annotation.TableName;
import com.fasterxml.jackson.annotation.JsonFormat;
import lombok.Data;
import lombok.EqualsAndHashCode;

import java.time.LocalDate;
import java.util.Date;

@Data
@TableName("t_class_schedule")
@EqualsAndHashCode(callSuper = true)
public class ClassSchedule extends BaseModel {

	private String classId;

	private String name;

	private String term;

	@JsonFormat(pattern = "yyyy-MM-dd")
	private LocalDate startDate;

	@JsonFormat(pattern = "yyyy-MM-dd")
	private LocalDate endDate;

	private String status;

	private Date publishedAt;

	private String publishedBy;

}
