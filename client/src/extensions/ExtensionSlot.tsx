// 渲染指定名称的前端扩展插槽，未注册外部组件时回退到 fallback。
import { Suspense, type ReactNode } from 'react';
import { ExtensionRegistry } from './registry';

interface ExtensionSlotProps {
  name: string;
  fallback?: ReactNode;
  slotProps?: Record<string, unknown>;
}

/** 扩展插槽渲染容器。 */
export default function ExtensionSlot({ name, fallback = null, slotProps = {} }: ExtensionSlotProps) {
  const components = ExtensionRegistry.getSlotComponents(name);
  if (components.length === 0) {
    return <>{fallback}</>;
  }
  return (
    <Suspense fallback={null}>
      {components.map((Comp, idx) => (
        <Comp key={`${name}-${idx}`} {...slotProps} />
      ))}
    </Suspense>
  );
}
