package cn.surveyking.server.domain.dto;

import lombok.Data;

import java.util.Date;

/** 分享链接的对外视图：只暴露 token 与可直接访问的相对地址，不暴露物理路径 */
@Data
public class FileShareView {

	private String id;

	private String token;

	private String url;

	private Date expireAt;

	private Integer maxDownloads;

}
