"use client";

import type { ReactNode } from "react";

/** Select that sends its form as soon as the value changes. */
export default function AutoSubmitSelect({
  id,
  name,
  defaultValue,
  children,
  style
}: {
  id?: string;
  name: string;
  defaultValue?: string;
  children: ReactNode;
  style?: React.CSSProperties;
}) {
  return (
    <select
      id={id}
      name={name}
      defaultValue={defaultValue}
      style={style}
      onChange={(event) => event.currentTarget.form?.requestSubmit()}
    >
      {children}
    </select>
  );
}
