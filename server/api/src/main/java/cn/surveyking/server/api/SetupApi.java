package cn.surveyking.server.api;

import cn.surveyking.server.domain.dto.SetupInitRequest;
import cn.surveyking.server.domain.dto.SetupStatusView;
import cn.surveyking.server.service.SetupService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** 首次部署初始化向导公开接口 */
@RestController
@RequiredArgsConstructor
@RequestMapping("${api.prefix}/public/setup")
public class SetupApi {

	private final SetupService setupService;

	@GetMapping("/status")
	public SetupStatusView status() {
		return setupService.getStatus();
	}

	@PostMapping("/init")
	public void init(@RequestBody SetupInitRequest request) {
		setupService.init(request);
	}

}
