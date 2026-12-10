// 班级课表主表保存请求 DTO。
package cn.surveyking.server.domain.dto;

import com.fasterxml.jackson.annotation.JsonFormat;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import lombok.Data;

import java.time.LocalDate;

@Data
public class ClassScheduleSaveRequest {

	private String id;

	@NotBlank(message = "班级不能为空")
	private String classId;

	@NotBlank(message = "课表名称不能为空")
	private String name;

	private String term;

	@NotNull(message = "开始日期不能为空")
	@JsonFormat(pattern = "yyyy-MM-dd")
	private LocalDate startDate;

	@NotNull(message = "结束日期不能为空")
	@JsonFormat(pattern = "yyyy-MM-dd")
	private LocalDate endDate;

}
