import type { CSSProperties, HTMLAttributes, ReactNode } from "react";

/**
 * An ear tag, shaped like the ones in the herd's ears (Eli, 2026-12-11: "shape
 * ear tags like real cattle tags"): a panel with sloped shoulders, a short
 * neck, and the button hole in it. The drawing is `.gf-tag` in theme.css.
 *
 * Every tag in the app is this one shape, at four sizes: `xs` on a face, `sm`
 * in a list row, `md` on a tile, `lg` on a big tile. What is written on the
 * panel is the caller's: a number, a name, or two tags stacked.
 */

export type TagShapeSize = "xs" | "sm" | "md" | "lg";

export interface TagShapeProps extends Omit<HTMLAttributes<HTMLSpanElement>, "color"> {
  /** The tag's own color and the ink that reads on it. None is a paper tag. */
  readonly swatch?: { readonly bg: string; readonly ink: string } | undefined;
  readonly size?: TagShapeSize;
  /** Classes for the panel: the text size, the padding, a minimum height. */
  readonly panelClassName?: string;
  readonly children: ReactNode;
}

const SIZE_CLASS: Readonly<Record<TagShapeSize, string>> = {
  xs: "gf-tag--xs",
  sm: "gf-tag--sm",
  md: "",
  lg: "gf-tag--lg",
};

export function TagShape({
  swatch,
  size = "md",
  className = "",
  panelClassName = "",
  style,
  children,
  ...rest
}: TagShapeProps) {
  const colors =
    swatch === undefined
      ? undefined
      : ({ "--gf-tag-bg": swatch.bg, "--gf-tag-ink": swatch.ink } as CSSProperties);
  return (
    <span
      {...rest}
      data-tag-shape={size}
      className={`gf-tag ${SIZE_CLASS[size]} ${className}`}
      style={{ ...colors, ...style }}
    >
      <span className={`gf-tag-panel ${panelClassName}`}>{children}</span>
    </span>
  );
}
