package cn.surveyking.server.preview;

import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Configuration;

/** 预览配置的注册入口：没有它 file-preview.* 不会被绑定，PreviewProperties 只能拿字段默认值 */
@Configuration
@EnableConfigurationProperties(PreviewProperties.class)
public class PreviewConfiguration {

}
