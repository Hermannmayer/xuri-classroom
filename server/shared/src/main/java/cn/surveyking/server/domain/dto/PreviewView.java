package cn.surveyking.server.domain.dto;

import lombok.Data;

/** 预览描述：mode 决定前端怎么渲染（inline 直接看 / html 服务端渲染 / client 前端渲染 / sidecar 交给外部服务 / download 只能下载） */
@Data
public class PreviewView {

	private boolean enabled;

	private String mode;

	private String url;

	private String name;

	private String mimeType;

	private Long fileSize;

}
