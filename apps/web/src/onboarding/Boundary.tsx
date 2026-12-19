// SPDX-License-Identifier: GPL-3.0-or-later
// Ranh giới lỗi riêng của module Hướng dẫn: phần hướng dẫn lỗi thì ẩn đi, không làm hỏng màn hình của app.
import { Component, type ReactNode } from 'react';

export class OnbBoundary extends Component<{ children: ReactNode; fallback?: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override componentDidCatch(e: unknown) {
    console.warn('[onboarding] lỗi giao diện hướng dẫn, đã ẩn', e);
  }
  override render() {
    return this.state.failed ? (this.props.fallback ?? null) : this.props.children;
  }
}

/** Bọc một thành phần của module trong ranh giới lỗi. */
export function safe<P extends object>(C: (p: P) => ReactNode) {
  const Wrapped = (p: P) => (
    <OnbBoundary>
      <C {...p} />
    </OnbBoundary>
  );
  return Wrapped;
}
