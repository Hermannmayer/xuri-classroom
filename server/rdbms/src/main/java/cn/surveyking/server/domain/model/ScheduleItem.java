// 课表课次明细实体，对应 t_schedule_item 表。
package cn.surveyking.server.domain.model;

import cn.surveyking.server.core.model.BaseModel;
import com.baomidou.mybatisplus.annotation.TableName;
import com.fasterxml.jackson.annotation.JsonFormat;
import lombok.Data;
import lombok.EqualsAndHashCode;

import java.time.LocalDate;
import java.util.Date;

@Data
@TableName("t_schedule_item")
@EqualsAndHashCode(callSuper = true)
public class ScheduleItem extends BaseModel {

	private String scheduleId;

	private String classId;

	private String courseId;

	private String teacherId;

	private String lessonTitle;

	@JsonFormat(pattern = "yyyy-MM-dd")
	private LocalDate lessonDate;

	private Integer dayOfWeek;

	private Integer periodNo;

	private Date startAt;

	private Date endAt;

	private String location;

	private String status;

	private String configJson;

}
