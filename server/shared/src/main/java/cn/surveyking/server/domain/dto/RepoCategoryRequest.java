package cn.surveyking.server.domain.dto;

import lombok.Data;




@Data
public class RepoCategoryRequest {


	private String name;






	private String parentId;







	private String parentPath;


	private String path;

}
