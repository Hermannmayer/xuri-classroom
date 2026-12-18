package cn.surveyking.server.impl;

import cn.surveyking.server.core.common.PaginationResponse;
import cn.surveyking.server.core.constant.ErrorCode;
import cn.surveyking.server.core.exception.ErrorCodeException;
import cn.surveyking.server.core.uitls.ExcelImportSecurity;
import cn.surveyking.server.core.uitls.SecurityContextUtils;
import cn.surveyking.server.domain.dto.*;
import cn.surveyking.server.domain.mapper.CommDictItemViewMapper;
import cn.surveyking.server.domain.mapper.CommDictViewMapper;
import cn.surveyking.server.domain.model.CommDict;
import cn.surveyking.server.domain.model.CommDictItem;
import cn.surveyking.server.mapper.CommDictMapper;
import cn.surveyking.server.service.BaseService;
import cn.surveyking.server.service.DictService;
import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import lombok.RequiredArgsConstructor;
import lombok.SneakyThrows;
import org.dhatim.fastexcel.reader.ReadableWorkbook;
import org.dhatim.fastexcel.reader.Row;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.io.IOException;
import java.io.InputStream;
import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.stream.Stream;

import static com.baomidou.mybatisplus.core.toolkit.StringUtils.isNotBlank;





@Transactional(rollbackFor = Exception.class)
@Service
@RequiredArgsConstructor
public class DictServiceImpl extends BaseService<CommDictMapper, CommDict> implements DictService {

	private final CommDictViewMapper dictViewMapper;

	private final CommDictItemViewMapper dictItemViewMapper;

	private final DictItemServiceImpl dictItemService;

	@Override
	public PaginationResponse<CommDictView> listDict(CommDictQuery query) {
		Page<CommDict> page = pageByQuery(query,
				Wrappers.<CommDict>lambdaQuery().like(isNotBlank(query.getName()), CommDict::getName, query.getName()));
		PaginationResponse<CommDictView> result = new PaginationResponse<>(page.getTotal(),
				dictViewMapper.toView(page.getRecords()));
		return result;
	}

	@Override
	public void addDict(CommDictRequest request) {
		save(dictViewMapper.fromRequest(request));
	}

	@Override
	public void updateDict(CommDictRequest request) {
		CommDict existing = request != null && isNotBlank(request.getId()) ? getById(request.getId()) : null;
		CommDict updated = dictViewMapper.fromRequest(request);
		if (existing != null && !isNotBlank(updated.getCode())) {
			updated.setCode(existing.getCode());
		}
		updateById(updated);
		if (existing != null && isNotBlank(existing.getCode()) && isNotBlank(updated.getCode())
				&& !existing.getCode().equals(updated.getCode())) {
			dictItemService.update(Wrappers.<CommDictItem>lambdaUpdate()
					.eq(CommDictItem::getDictCode, existing.getCode())
					.set(CommDictItem::getDictCode, updated.getCode()));
		}
	}

	@Override
	public void deleteDict(String id) {
		CommDict commDict = getById(id);
		if (commDict == null) {
			return;
		}
		removeById(id);
		dictItemService.remove(Wrappers.<CommDictItem>lambdaUpdate().eq(CommDictItem::getDictCode, commDict.getCode()));
	}

	@Override
	public PaginationResponse<CommDictItemView> listDictItem(CommDictItemQuery query) {
		Page<CommDictItem> page = dictItemService.pageByQuery(query, Wrappers.<CommDictItem>lambdaQuery()
				.eq(isNotBlank(query.getDictCode()), CommDictItem::getDictCode, query.getDictCode()));
		PaginationResponse<CommDictItemView> result = new PaginationResponse<>(page.getTotal(),
				dictItemViewMapper.toView(page.getRecords()));
		return result;
	}

	@Override
	public void saveOrUpdateDictItem(CommDictItemRequest request) {
		dictItemService.saveOrUpdate(dictItemViewMapper.fromRequest(request));
	}

	@Override
	public void deleteDictItem(String id) {
		dictItemService.removeById(id);
	}

	@Override
	@SneakyThrows
	public void importDictItem(CommDictItemRequest request) {
		ExcelImportSecurity.validateFile(request.getFile());
		ExcelImportSecurity.RowGuard rowGuard = ExcelImportSecurity.newRowGuard();
		try (InputStream is = request.getFile().getInputStream(); ReadableWorkbook wb = new ReadableWorkbook(is)) {
			wb.getSheets().forEach(sheet -> {
				try (Stream<Row> rows = sheet.openStream()) {
					List<CommDictItem> itemList = new ArrayList<>();
					rows.forEach(r -> {
						rowGuard.validate(r);
						if (r.getRowNum() == 1) {
							return;
						}
						CommDictItem item = new CommDictItem();
						item.setDictCode(request.getDictCode());
						item.setItemName(getCellTextSafe(r, 0));
						item.setItemValue(getCellTextSafe(r, 1));
						item.setParentItemValue(getCellTextSafe(r, 2));
						item.setItemLevel(getCellIntSafe(r, 3, 1));
						item.setItemOrder(getCellIntSafe(r, 4, 1));
						item.setCreateAt(new Date());
						item.setCreateBy(SecurityContextUtils.getUserId());
						itemList.add(item);
						if (itemList.size() == 10000) {
							dictItemService.saveBatch(itemList);
							itemList.clear();
						}
					});
					if (itemList.size() > 0) {
						dictItemService.saveBatch(itemList);
					}
				}
				catch (IOException e) {
					throw new ErrorCodeException(ErrorCode.FileParseError, "模板解析失败");
				}
			});
		}
	}

	private String getCellTextSafe(Row row, int cellIndex) {
		if (row == null || cellIndex >= row.getCellCount() || row.getCell(cellIndex) == null) {
			return null;
		}
		try {
			return row.getCellText(cellIndex);
		}
		catch (Exception ex) {
			return row.getCellRawValue(cellIndex).orElse(null);
		}
	}

	private int getCellIntSafe(Row row, int cellIndex, int defaultValue) {
		if (row == null || cellIndex >= row.getCellCount() || row.getCell(cellIndex) == null) {
			return defaultValue;
		}
		try {
			return row.getCellAsNumber(cellIndex).map(BigDecimal::intValue).orElse(defaultValue);
		}
		catch (Exception ex) {
			String raw = getCellTextSafe(row, cellIndex);
			if (isNotBlank(raw)) {
				try {
					return new BigDecimal(raw.trim()).intValue();
				}
				catch (NumberFormatException ignored) {
				}
			}
			return defaultValue;
		}
	}

	@Override
	public List<CommDictView> selectDict() {
		return dictViewMapper.toView(list());
	}

}
