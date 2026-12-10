// 作息节次模板实体，对应 t_schedule_period 表。
package cn.surveyking.server.domain.model;

import cn.surveyking.server.core.model.BaseModel;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;
import lombok.EqualsAndHashCode;

@Data
@TableName("t_schedule_period")
@EqualsAndHashCode(callSuper = true)
public class SchedulePeriod extends BaseModel {

	private Integer periodNo;

	private String name;

	private String startTime;

	private String endTime;

	private Integer sortCode;

}
