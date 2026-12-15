import { useState } from 'react';
import { DatePicker, Input, TimePicker } from 'antd';
import dayjs from 'dayjs';
import type { QuestionComponentProps } from '../types';
import { QuestionFrame, questionA11yIds, useAnswerState } from './shared';
import { blankAnswer, blankId, blankText, inputRule } from './answers';

/** 填空：answer = { [空位id]: 文本 }；日期/时间类型直接渲染选择器，文本类型在输入/粘贴/失焦三处做过滤与校验 */
export default function FillBlank(props: QuestionComponentProps) {
  const { schema, mode, disabled, number } = props;
  const [answer, setAnswer] = useAnswerState(props);
  const [error, setError] = useState<string>();
  const id = blankId(schema);
  const text = blankText(answer, id);
  const dataType = schema.attribute?.dataType;
  const rule = inputRule(dataType, schema.attribute?.textLimit);
  const readOnly = mode === 'edit' || Boolean(disabled);

  const { labelId, descId } = questionA11yIds(schema);

  const sanitize = (raw: string) => (rule.filter ? rule.filter(raw) : raw);
  const commit = (raw: string) => {
    const clean = sanitize(raw);
    setAnswer(blankAnswer(id, clean));
    if (error) setError(undefined);
    return clean;
  };

  if (dataType === 'date' || dataType === 'dateTime') {
    const isDateTime = dataType === 'dateTime';
    const format = isDateTime ? 'YYYY-MM-DD HH:mm' : 'YYYY-MM-DD';
    const parsed = text && dayjs(text).isValid() ? dayjs(text) : null;
    return (
      <QuestionFrame schema={schema} number={number}>
        <DatePicker
          style={{ width: '100%', maxWidth: 280 }}
          showTime={isDateTime ? { format: 'HH:mm' } : false}
          format={format}
          value={parsed}
          disabled={readOnly}
          allowClear
          placeholder={schema.attribute?.placeholder || (isDateTime ? '请选择日期时间' : '请选择日期')}
          onChange={(d) => setAnswer(blankAnswer(id, d ? d.format(format) : ''))}
        />
      </QuestionFrame>
    );
  }

  if (dataType === 'time') {
    const parsed = text && dayjs(text, 'HH:mm:ss', true).isValid()
      ? dayjs(text, 'HH:mm:ss')
      : text && dayjs(text, 'HH:mm', true).isValid()
        ? dayjs(text, 'HH:mm')
        : null;
    return (
      <QuestionFrame schema={schema} number={number}>
        <TimePicker
          style={{ width: '100%', maxWidth: 220 }}
          format="HH:mm"
          value={parsed}
          disabled={readOnly}
          allowClear
          placeholder={schema.attribute?.placeholder || '请选择时间'}
          onChange={(d) => setAnswer(blankAnswer(id, d ? d.format('HH:mm') : ''))}
        />
      </QuestionFrame>
    );
  }

  return (
    <QuestionFrame schema={schema} number={number}>
      <Input
        style={{ maxWidth: 380 }}
        aria-labelledby={labelId}
        aria-describedby={descId}
        aria-invalid={error ? true : undefined}
        value={text}
        placeholder={schema.attribute?.placeholder || '请输入'}
        disabled={readOnly}
        maxLength={rule.maxLength}
        inputMode={rule.inputMode}
        type={rule.inputMode === 'tel' || rule.inputMode === 'numeric' || rule.inputMode === 'decimal' ? 'tel' : 'text'}
        status={error ? 'error' : undefined}
        onChange={(e) => {
          const clean = commit(e.target.value);

          if (clean !== e.target.value) e.target.value = clean;
        }}
        onCompositionEnd={(e) => {
          const el = e.target as HTMLInputElement;
          const clean = commit(el.value);
          if (clean !== el.value) el.value = clean;
        }}
        onPaste={(e) => {
          const pasted = e.clipboardData.getData('text');
          const clean = sanitize(pasted);
          if (clean !== pasted) {
            e.preventDefault();
            commit(`${text}${clean}`);
          }
        }}
        onBlur={() => !readOnly && setError(rule.validate?.(text))}
      />

      <div
        role="status"
        aria-live="polite"
        style={{ color: 'var(--bp-orange)', fontSize: 11, marginTop: error ? 4 : 0 }}
      >
        {error}
      </div>
    </QuestionFrame>
  );
}
