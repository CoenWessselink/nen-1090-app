import { t, useLanguage } from '@/i18n';
import type { ReactNode } from "react";
import { ChevronLeft } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/Button";
import "./workflow.css";
import { WorkPhoto, type WorkPhotoKind } from '@/components/media/WorkPhoto';

type Props = {
  title: string;
  subtitle?: string;
  children: ReactNode;
  backTo?: string | null;
  rightSlot?: ReactNode;
  photo?: WorkPhotoKind;
  className?: string;
};

export function MobilePageScaffold({
  title,
  subtitle,
  children,
  backTo = null,
  rightSlot,
  photo,
  className = "",
}: Props) {
  useLanguage();
  const navigate = useNavigate();

  return (
    <div className={`wi-page mobile-page ${className}`.trim()}>
      <header className="wi-workflow-header">
        <div className="wi-workflow-heading-copy">
          {photo ? <WorkPhoto kind={photo} className="wi-workflow-heading-photo" /> : null}
          <div>
          {backTo ? (
            <Button
              type="button"
              variant="ghost"
              className="wi-back"
              onClick={() => navigate(backTo)}
            >
              <ChevronLeft size={16} />{t(" Terug")}</Button>
          ) : null}
          {title ? <h1>{title}</h1> : null}
          {subtitle ? <p>{subtitle}</p> : null}
          </div>
        </div>
        {rightSlot ? <div className="wi-actions">{rightSlot}</div> : null}
      </header>
      <div className="wi-workflow-body">{children}</div>
    </div>
  );
}
