// 公开特性开关查询接口：供前端 FeatureFlagProvider 初始化加载模块开关。
package cn.surveyking.server.api;

import cn.surveyking.server.service.FeatureFlagService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

@RestController
@RequestMapping("${api.prefix}/public")
@RequiredArgsConstructor
public class FeatureFlagApi {

	private final FeatureFlagService featureFlagService;

	@GetMapping("/features")
	public Map<String, Boolean> features() {
		return featureFlagService.getAllFeatures();
	}

}
