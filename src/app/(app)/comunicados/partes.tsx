import type { ReactNode } from "react";
import { Panel } from "@/components/ui/Panel";

export function Contenido({ children }: { children: ReactNode }) {
  return <div className="flex flex-col gap-4 px-[34px] pb-10 pt-[26px]">{children}</div>;
}

// A read that failed, in place of the page's content.
export function Fallo({ children }: { children: ReactNode }) {
  return (
    <Panel>
      <p role="alert" className="text-accent-deep">
        {children}
      </p>
    </Panel>
  );
}
