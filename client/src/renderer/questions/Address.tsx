import { useMemo } from 'react';
import { Cascader, Input } from 'antd';
import type { QuestionComponentProps } from '../types';
import { addressAnswer, addressText } from './answers';
import { QuestionFrame, useAnswerState } from './shared';
import { formatAddressValue, getChinaAreaOptions, parseAddressValue } from '../data/chinaArea';

/** 地址：省/市/区三级联动选择 + 可选详细地址，存储仍兼容 { [questionId]: '省 市 区 详细地址' } */
export default function Address(props: QuestionComponentProps) {
  const { schema, mode, disabled, number } = props;
  const [answer, setAnswer] = useAnswerState(props);
  const locked = mode === 'edit' || Boolean(disabled);
  const options = useMemo(() => getChinaAreaOptions(), []);
  const raw = addressText(answer, schema.id);
  const { region, detail } = useMemo(() => parseAddressValue(raw), [raw]);
  const showDetail = schema.attribute?.addressDetail !== false;

  const commit = (nextRegion: string[], nextDetail: string) => {
    setAnswer(addressAnswer(schema.id, formatAddressValue(nextRegion, nextDetail)));
  };

  return (
    <QuestionFrame schema={schema} number={number}>
      <div className="sk-address" style={{ display: 'flex', flexDirection: 'column', gap: 8, maxWidth: 460 }}>
        <Cascader
          options={options}
          value={region}
          disabled={locked}
          allowClear
          showSearch={{
            filter: (inputValue, path) =>
              path.some((option) => String(option.label ?? '').toLowerCase().includes(inputValue.toLowerCase())),
          }}
          placeholder="请选择省 / 市 / 区"
          style={{ width: '100%' }}
          onChange={(val) => commit((val as string[] | undefined) ?? [], detail)}
        />
        {showDetail && (
          <Input
            value={detail}
            disabled={locked}
            allowClear
            placeholder={schema.attribute?.placeholder || '请输入详细地址（街道、门牌号等）'}
            aria-label="详细地址"
            onChange={(e) => commit(region, e.target.value)}
          />
        )}
      </div>
    </QuestionFrame>
  );
}
