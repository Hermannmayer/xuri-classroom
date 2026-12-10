// 课次定时发卷绑定实体，对应 t_schedule_exam_binding 表。
package cn.surveyking.server.domain.model;

import cn.surveyking.server.core.model.BaseModel;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;
import lombok.EqualsAndHashCode;

import java.util.Date;

@Data
@TableName("t_schedule_exam_binding")
@EqualsAndHashCode(callSuper = true)
public class ScheduleExamBinding extends BaseModel {

	private String scheduleItemId;

	private String classId;

	private String courseId;

	private String projectId;

	private String sessionName;

	private String sessionId;

	private String classResourceId;

	private String dispatchMode;

	private String relativeAnchor;

	private Integer offsetMinutes;

	private Date triggerAt;

	private Date examStartAt;

	private Date examEndAt;

	private String dispatchStatus;

	private Boolean autoNotify;

	private String errorMsg;

	private Date dispatchedAt;

}
