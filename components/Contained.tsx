"use client";

import { Component, type ReactNode } from "react";

/** Whatever breaks in here stays in here: the rest of the page carries on without it. */
export default class Contained extends Component<
  { children: ReactNode; fallback?: ReactNode; onFail?: () => void },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    console.error(error);
    this.props.onFail?.();
  }

  render() {
    return this.state.failed ? (this.props.fallback ?? null) : this.props.children;
  }
}
