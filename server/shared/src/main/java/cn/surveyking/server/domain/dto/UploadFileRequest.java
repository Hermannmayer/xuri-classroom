package cn.surveyking.server.domain.dto;

import com.fasterxml.jackson.annotation.JsonIgnore;
import lombok.Data;
import org.springframework.web.multipart.MultipartFile;





@Data
public class UploadFileRequest {




	private String basePath;

	private MultipartFile file;

	private int fileType;

	private String id;

	private String projectId;


	private String ownerType;

	private String ownerId;

	private String questionId;

	private String folderId;




	private Boolean publicRead;

	private java.util.Map<String, Object> options;

	@JsonIgnore
	public Boolean publicUpload;

	@JsonIgnore
	private Boolean allowAvatarPublicRead;

}
