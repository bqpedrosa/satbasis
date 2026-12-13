"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui";

const WINDOW_SIZE = 5;

type ActivityPaginationProps = {
  page: number;
  totalPages: number;
  onPageChange: (page: number) => void;
};

export const ActivityPagination = ({
  page,
  totalPages,
  onPageChange,
}: Readonly<ActivityPaginationProps>) => {
  const t = useTranslations("Activity");
  const windowStart = Math.min(
    Math.max(page - 2, 1),
    Math.max(1, totalPages - WINDOW_SIZE + 1),
  );
  const windowEnd = Math.min(totalPages, windowStart + WINDOW_SIZE - 1);
  const pages = Array.from(
    { length: windowEnd - windowStart + 1 },
    (_, index) => windowStart + index,
  );
  const handlePageChange = (next: number) => () => onPageChange(next);

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-t p-3">
      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          data-testid="activity-first-page"
          disabled={page <= 1}
          onClick={handlePageChange(1)}
        >
          {t("pagination.first")}
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          data-testid="activity-previous-page"
          disabled={page <= 1}
          onClick={handlePageChange(page - 1)}
        >
          <ChevronLeft className="size-4" aria-hidden="true" />
          {t("pagination.previous")}
        </Button>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-2">
        <span
          data-testid="activity-page"
          className="text-sm text-muted-foreground"
        >
          {t("pagination.pageOf", { page, totalPages })}
        </span>
        <div className="flex items-center gap-1">
          {pages.map((number) => (
            <Button
              key={number}
              type="button"
              variant={number === page ? "default" : "outline"}
              size="sm"
              data-testid={`activity-page-number-${number}`}
              aria-current={number === page ? "page" : undefined}
              disabled={number === page}
              onClick={handlePageChange(number)}
            >
              {number}
            </Button>
          ))}
        </div>
      </div>
      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          data-testid="activity-next-page"
          disabled={page >= totalPages}
          onClick={handlePageChange(page + 1)}
        >
          {t("pagination.next")}
          <ChevronRight className="size-4" aria-hidden="true" />
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          data-testid="activity-last-page"
          disabled={page >= totalPages}
          onClick={handlePageChange(totalPages)}
        >
          {t("pagination.last")}
        </Button>
      </div>
    </div>
  );
};
