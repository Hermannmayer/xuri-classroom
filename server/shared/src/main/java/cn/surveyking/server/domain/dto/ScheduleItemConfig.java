// 课次明细扩展配置（对应 t_schedule_item.config_json）。
package cn.surveyking.server.domain.dto;

import lombok.Data;

import java.util.ArrayList;
import java.util.List;

@Data
public class ScheduleItemConfig {

	private List<String> fileIds = new ArrayList<>();

	private List<String> repoIds = new ArrayList<>();

	private String summary;

	private Boolean allowTeacherOverlap;

	/** 配套题库开放周期：LESSON_DAY（默认，仅上课当天）| FROM_LESSON_DAY（上课当日起）| SCHEDULE（随已发布课表全周期） */
	private String repoAccessMode;

}
