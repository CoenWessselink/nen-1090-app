import { t, useLanguage } from '@/i18n';
import { ChevronLeft, ChevronRight } from 'lucide-react';

export function DataTablePagination({
  page,
  pageSize,
  total,
  onPageChange,
}: {
  page: number;
  pageSize: number;
  total: number;
  onPageChange: (page: number) => void;
}) {
  useLanguage();
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <div className="datatable-pagination">
      <span>{t("Pagina {value0} van {value1}", { value0: page, value1: totalPages })}</span>
      <div className="toolbar-cluster">
        <button type="button" className="icon-button" onClick={() => onPageChange(Math.max(1, page - 1))} disabled={page <= 1} aria-label={t("Vorige pagina")}>
          <ChevronLeft size={16} />
        </button>
        <button type="button" className="icon-button" onClick={() => onPageChange(Math.min(totalPages, page + 1))} disabled={page >= totalPages} aria-label={t("Volgende pagina")}>
          <ChevronRight size={16} />
        </button>
      </div>
    </div>
  );
}
