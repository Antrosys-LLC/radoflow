import type { ComponentType } from "react";

/**
 * What every icon in this app accepts, whether it came from lucide or was
 * drawn here. Declared once so a heading, a nav entry or a stat tile can take
 * either without each of them widening its own prop type.
 */
export interface IconProps {
  className?: string | undefined;
}

export type IconComponent = ComponentType<IconProps>;
