import type { ReactNode } from "react";

export function AgentMessage({ children }: { children: ReactNode }) {
  return (
    <p
      data-qa="agent-message"
      className="font-serif text-[19px] leading-[1.4] max-[701px]:text-[17px] max-[341px]:text-base text-pretty italic"
    >
      {children}
    </p>
  );
}
