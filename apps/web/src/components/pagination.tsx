"use client";

import {
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui";

const SIBLING_COUNT = 1;
const BOUNDARY_COUNT = 1;

type PaginationProps = {
  page: number;
  totalPages: number;
  onPageChange: (page: number) => void;
};

type PaginationItem = number | "ellipsis-start" | "ellipsis-end";

const range = (start: number, end: number) =>
  start > end
    ? []
    : Array.from({ length: end - start + 1 }, (_, index) => start + index);

const buildPaginationItems = (
  page: number,
  totalPages: number,
): PaginationItem[] => {
  const siblingsStart = Math.max(
    Math.min(
      page - SIBLING_COUNT,
      totalPages - BOUNDARY_COUNT - SIBLING_COUNT * 2 - 1,
    ),
    BOUNDARY_COUNT + 2,
  );
  const siblingsEnd = Math.min(
    Math.max(page + SIBLING_COUNT, BOUNDARY_COUNT + SIBLING_COUNT * 2 + 2),
    totalPages - BOUNDARY_COUNT - 1,
  );

  const items: PaginationItem[] = range(
    1,
    Math.min(BOUNDARY_COUNT, totalPages),
  );

  if (siblingsStart > BOUNDARY_COUNT + 2) {
    items.push("ellipsis-start");
  } else if (BOUNDARY_COUNT + 1 < totalPages - BOUNDARY_COUNT) {
    items.push(BOUNDARY_COUNT + 1);
  }

  items.push(...range(siblingsStart, siblingsEnd));

  if (siblingsEnd < totalPages - BOUNDARY_COUNT - 1) {
    items.push("ellipsis-end");
  } else if (totalPages - BOUNDARY_COUNT > BOUNDARY_COUNT) {
    items.push(totalPages - BOUNDARY_COUNT);
  }

  items.push(
    ...range(
      Math.max(totalPages - BOUNDARY_COUNT + 1, BOUNDARY_COUNT + 1),
      totalPages,
    ),
  );

  return items;
};

export const Pagination = ({
  page,
  totalPages,
  onPageChange,
}: Readonly<PaginationProps>) => {
  const t = useTranslations("Pagination");
  const items = buildPaginationItems(page, totalPages);

  return (
    <nav
      aria-label={t("label")}
      className="sticky bottom-0 z-[25] flex flex-nowrap items-center gap-2 border-t bg-card p-3 @min-[40rem]/ledger:static @min-[40rem]/ledger:z-auto"
    >
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="hidden @min-[40rem]/ledger:inline-flex"
        data-testid="pagination-first-page"
        aria-label={t("first")}
        disabled={page <= 1}
        onClick={() => onPageChange(1)}
      >
        <ChevronsLeft className="size-4" aria-hidden="true" />
      </Button>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="min-h-11 @min-[40rem]/ledger:min-h-0"
        data-testid="pagination-previous-page"
        aria-label={t("previous")}
        disabled={page <= 1}
        onClick={() => onPageChange(page - 1)}
      >
        <ChevronLeft className="size-4" aria-hidden="true" />
      </Button>
      <span
        data-testid="pagination-page"
        className="whitespace-nowrap text-sm text-muted-foreground"
      >
        {t("pageOf", { page, totalPages })}
      </span>
      {items.map((item) =>
        item === "ellipsis-start" || item === "ellipsis-end" ? (
          <span
            key={item}
            data-testid="pagination-ellipsis"
            className="hidden px-1 text-sm text-muted-foreground @min-[40rem]/ledger:inline-flex"
          >
            <span aria-hidden="true">…</span>
            <span className="sr-only">{t("morePages")}</span>
          </span>
        ) : (
          <Button
            key={item}
            type="button"
            variant={item === page ? "default" : "outline"}
            size="sm"
            className="hidden @min-[40rem]/ledger:inline-flex"
            data-testid={`pagination-page-number-${item}`}
            aria-label={t("goToPage", { page: item })}
            aria-current={item === page ? "page" : undefined}
            disabled={item === page}
            onClick={() => onPageChange(item)}
          >
            {item}
          </Button>
        ),
      )}
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="min-h-11 @min-[40rem]/ledger:min-h-0"
        data-testid="pagination-next-page"
        aria-label={t("next")}
        disabled={page >= totalPages}
        onClick={() => onPageChange(page + 1)}
      >
        <ChevronRight className="size-4" aria-hidden="true" />
      </Button>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="hidden @min-[40rem]/ledger:inline-flex"
        data-testid="pagination-last-page"
        aria-label={t("last")}
        disabled={page >= totalPages}
        onClick={() => onPageChange(totalPages)}
      >
        <ChevronsRight className="size-4" aria-hidden="true" />
      </Button>
    </nav>
  );
};
