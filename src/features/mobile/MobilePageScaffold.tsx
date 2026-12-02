import type { ReactNode } from "react";
import { ChevronLeft } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/Button";
import "./workflow.css";

type Props = {
  title: string;
  subtitle?: string;
  children: ReactNode;
  backTo?: string | null;
  rightSlot?: ReactNode;
};

export function MobilePageScaffold({
  title,
  subtitle,
  children,
  backTo = null,
  rightSlot,
}: Props) {
  const navigate = useNavigate();

  return (
    <div className="wi-page mobile-page">
      <header className="wi-workflow-header">
        <div>
          {backTo ? (
            <Button
              type="button"
              variant="ghost"
              className="wi-back"
              onClick={() => navigate(backTo)}
            >
              <ChevronLeft size={16} /> Terug
            </Button>
          ) : null}
          {title ? <h1>{title}</h1> : null}
          {subtitle ? <p>{subtitle}</p> : null}
        </div>
        {rightSlot ? <div className="wi-actions">{rightSlot}</div> : null}
      </header>
      <div className="wi-workflow-body">{children}</div>
    </div>
  );
}
