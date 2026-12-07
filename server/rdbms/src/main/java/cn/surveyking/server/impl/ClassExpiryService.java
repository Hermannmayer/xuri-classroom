package cn.surveyking.server.impl;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

/** 每天凌晨检查一次教学班的有效期，过期即停用并把没有其他班的学员一起停用 */
@Slf4j
@Service
@RequiredArgsConstructor
public class ClassExpiryService {

	private final ClassServiceImpl classService;

	@Scheduled(cron = "0 20 1 * * ?")
	public void expireClasses() {
		try {
			int changed = classService.expireClasses();
			if (changed > 0) {
				log.info("[class-expiry] 本次停用 {} 个到期班级", changed);
			}
		}
		catch (Exception e) {
			log.error("[class-expiry] 到期班级检查失败", e);
		}
	}

}
