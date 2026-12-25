/** A set of things to choose from. While it is on screen, D-pad, stick, A and B belong to it. Mark the item to start on with data-first. */
import { useEffect, useRef, type HTMLAttributes, type ReactNode } from 'react';
import { openLayer, type Presses } from './pad';
export function Layer({ on = {}, children, ...rest }: { on?: Presses; children: ReactNode } & HTMLAttributes<HTMLDivElement>): ReactNode {
  const el = useRef<HTMLDivElement>(null), ref = useRef(on); ref.current = on;
  useEffect(() => openLayer(el.current!, ref), []);
  return <div ref={el} {...rest}>{children}</div>;
}
