// 挂载外部扩展注册的全局 Context 包装器，未注册扩展时直接透传 children。
import type { ReactNode } from 'react';
import { ExtensionRegistry } from './registry';

export default function ExtensionRoot({ children }: { children: ReactNode }) {
  const wrappers = ExtensionRegistry.getWrappers();
  return wrappers.reduceRight<ReactNode>((acc, Wrapper) => <Wrapper>{acc}</Wrapper>, children);
}
