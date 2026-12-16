package cn.surveyking.server.api;

import cn.surveyking.server.core.constant.ErrorCode;
import cn.surveyking.server.core.exception.ErrorCodeException;
import cn.surveyking.server.core.mvc.advice.GlobalExceptionHandler;
import cn.surveyking.server.core.mvc.advice.RdbmsExceptionHandler;
import jakarta.validation.Valid;
import jakarta.validation.ValidationException;
import jakarta.validation.constraints.NotBlank;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.dao.CannotAcquireLockException;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.MediaType;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.Date;

import static org.hamcrest.Matchers.containsString;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class ErrorStatusTest {

	private MockMvc mockMvc;

	@BeforeEach
	void setUp() {
		mockMvc = MockMvcBuilders.standaloneSetup(new ProbeController())
				.setControllerAdvice(new RdbmsExceptionHandler(), new GlobalExceptionHandler()).build();
	}

	@Test
	@DisplayName("缺少请求参数 → 400 + code 40001 + 具体参数名")
	void missingParameterIsBadRequest() throws Exception {
		mockMvc.perform(get("/probe/missing")).andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.code").value(ErrorCode.REQUEST_PARAM_MISSING.code))
				.andExpect(jsonPath("$.message", containsString("name")));
	}

	@Test
	@DisplayName("参数类型不匹配 → 400 + code 40002 + 具体参数名")
	void typeMismatchIsBadRequest() throws Exception {
		mockMvc.perform(get("/probe/type").param("count", "abc")).andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.code").value(ErrorCode.REQUEST_PARAM_TYPE_MISMATCH.code))
				.andExpect(jsonPath("$.message", containsString("count")));
	}

	@Test
	@DisplayName("@Valid 校验失败 → 400 + code 40003 + 具体提示")
	void methodArgNotValidIsBadRequest() throws Exception {
		mockMvc.perform(post("/probe/valid").contentType(MediaType.APPLICATION_JSON).content("{}"))
				.andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.code").value(ErrorCode.REQUEST_VALIDATION_FAILED.code))
				.andExpect(jsonPath("$.message", containsString("班级名称不能为空")));
	}

	@Test
	@DisplayName("请求体 JSON 语法错误 → 400 + code 40004")
	void malformedJsonIsBadRequest() throws Exception {
		mockMvc.perform(post("/probe/body").contentType(MediaType.APPLICATION_JSON).content("{bad"))
				.andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.code").value(ErrorCode.REQUEST_BODY_MALFORMED.code))
				.andExpect(jsonPath("$.message", containsString("JSON")));
	}

	@Test
	@DisplayName("请求体字段日期格式错误 → 400 + code 40005 + 字段名")
	void invalidDateFieldIsBadRequest() throws Exception {
		mockMvc.perform(post("/probe/body").contentType(MediaType.APPLICATION_JSON)
				.content("{\"validFrom\":\"not-a-date\"}")).andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.code").value(ErrorCode.REQUEST_FIELD_FORMAT_ERROR.code))
				.andExpect(jsonPath("$.message", containsString("validFrom")))
				.andExpect(jsonPath("$.message", containsString("yyyy-MM-dd HH:mm:ss")));
	}

	@Test
	@DisplayName("IllegalArgumentException → 400 + code 40006")
	void illegalArgumentIsBadRequest() throws Exception {
		mockMvc.perform(get("/probe/illegal-arg")).andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.code").value(ErrorCode.REQUEST_ARGUMENT_INVALID.code))
				.andExpect(jsonPath("$.message", containsString("提示词 id 不能为空")));
	}

	@Test
	@DisplayName("业务校验异常 → 400 + code 400")
	void validationIsBadRequest() throws Exception {
		mockMvc.perform(get("/probe/validation")).andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.code").value(400));
	}

	@Test
	@DisplayName("AccessDenied → 403 + code 403，且保留可读原因")
	void accessDeniedIsForbidden() throws Exception {
		mockMvc.perform(get("/probe/denied")).andExpect(status().isForbidden())
				.andExpect(jsonPath("$.code").value(403)).andExpect(jsonPath("$.message").value("无权访问"));
	}

	@Test
	@DisplayName("业务码 PermVerifyFailed(4006) → 403，body 仍是业务码")
	void permVerifyFailedIsForbidden() throws Exception {
		mockMvc.perform(get("/probe/perm")).andExpect(status().isForbidden())
				.andExpect(jsonPath("$.code").value(4006));
	}

	@Test
	@DisplayName("业务码 ProjectNotFound(4004) → 404，body 仍是业务码")
	void projectNotFoundIsNotFound() throws Exception {
		mockMvc.perform(get("/probe/notfound")).andExpect(status().isNotFound())
				.andExpect(jsonPath("$.code").value(4004));
	}

	@Test
	@DisplayName("唯一键冲突 → 409 + code 40901")
	void duplicateKeyIsConflict() throws Exception {
		mockMvc.perform(get("/probe/dup")).andExpect(status().isConflict())
				.andExpect(jsonPath("$.code").value(ErrorCode.DATA_DUPLICATE.code));
	}

	@Test
	@DisplayName("字段超长 → 400 + code 40902 + 列名")
	void dataTooLongIsIntegrityViolation() throws Exception {
		mockMvc.perform(get("/probe/too-long")).andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.code").value(ErrorCode.DATA_INTEGRITY_VIOLATION.code))
				.andExpect(jsonPath("$.message", containsString("name")));
	}

	@Test
	@DisplayName("数据库锁冲突 → 409 + code 40903")
	void concurrencyFailureIsConflict() throws Exception {
		mockMvc.perform(get("/probe/lock")).andExpect(status().isConflict())
				.andExpect(jsonPath("$.code").value(ErrorCode.DATA_CONCURRENCY_CONFLICT.code));
	}

	@Test
	@DisplayName("服务繁忙 SERVICE_BUSY(50301) → 503")
	void serviceBusyIsServiceUnavailable() throws Exception {
		mockMvc.perform(get("/probe/busy")).andExpect(status().isServiceUnavailable())
				.andExpect(jsonPath("$.code").value(ErrorCode.SERVICE_BUSY.code));
	}

	@Test
	@DisplayName("其余业务码（如 SurveySubmitted 4012）→ 400")
	void otherBusinessCodeIsBadRequest() throws Exception {
		mockMvc.perform(get("/probe/business")).andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.code").value(4012));
	}

	@Test
	@DisplayName("未预期异常 → 500 + code 500")
	void unexpectedIsInternalError() throws Exception {
		mockMvc.perform(get("/probe/boom")).andExpect(status().isInternalServerError())
				.andExpect(jsonPath("$.code").value(500));
	}

	@Test
	@DisplayName("方法不支持 → 405")
	void methodNotAllowed() throws Exception {
		mockMvc.perform(post("/probe/missing")).andExpect(status().isMethodNotAllowed())
				.andExpect(jsonPath("$.code").value(405))
				.andExpect(jsonPath("$.message", containsString("不支持的请求方式")));
	}

	static class DatePayload {

		public Date validFrom;

	}

	static class NamePayload {

		@NotBlank(message = "班级名称不能为空")
		public String name;

	}

	@RestController
	@RequestMapping("/probe")
	static class ProbeController {

		@GetMapping("/missing")
		String missing(@RequestParam String name) {
			return name;
		}

		@GetMapping("/type")
		String type(@RequestParam Integer count) {
			return String.valueOf(count);
		}

		@PostMapping("/valid")
		String valid(@Valid @RequestBody NamePayload payload) {
			return payload.name;
		}

		@PostMapping("/body")
		String body(@RequestBody DatePayload payload) {
			return String.valueOf(payload.validFrom);
		}

		@GetMapping("/illegal-arg")
		String illegalArg() {
			throw new IllegalArgumentException("提示词 id 不能为空");
		}

		@GetMapping("/validation")
		String validation() {
			throw new ValidationException("bad");
		}

		@GetMapping("/denied")
		String denied() {
			throw new AccessDeniedException("无权访问");
		}

		@GetMapping("/perm")
		String perm() {
			throw new ErrorCodeException(ErrorCode.PermVerifyFailed);
		}

		@GetMapping("/notfound")
		String notfound() {
			throw new ErrorCodeException(ErrorCode.ProjectNotFound);
		}

		@GetMapping("/dup")
		String dup() {
			throw new DuplicateKeyException("Duplicate entry 'x' for key 'uk_name'");
		}

		@GetMapping("/too-long")
		String tooLong() {
			throw new DataIntegrityViolationException("Data too long for column 'name' at row 1");
		}

		@GetMapping("/lock")
		String lock() {
			throw new CannotAcquireLockException("Deadlock found when trying to get lock");
		}

		@GetMapping("/busy")
		String busy() {
			throw new ErrorCodeException(ErrorCode.SERVICE_BUSY, "当前附件打包任务过多，请稍后再试");
		}

		@GetMapping("/business")
		String business() {
			throw new ErrorCodeException(ErrorCode.SurveySubmitted);
		}

		@GetMapping("/boom")
		String boom() {
			throw new IllegalStateException("boom");
		}

	}

}
