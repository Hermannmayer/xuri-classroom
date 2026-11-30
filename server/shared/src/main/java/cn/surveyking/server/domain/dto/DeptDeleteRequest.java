package cn.surveyking.server.domain.dto;

import lombok.Data;















@Data
public class DeptDeleteRequest {


	private String id;


	private String memberAction;


	private String moveToDeptId;

	private Boolean deleteFiles;

}
