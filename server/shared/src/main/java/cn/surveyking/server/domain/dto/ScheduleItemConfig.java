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

}
