"use client";

import { useTranslations } from "next-intl";
import {
  type KeyboardEvent,
  type ReactNode,
  useId,
  useRef,
  useState,
} from "react";
import { Button } from "@/components/ui";
import { segmentedItemClass } from "./segmented-item-class";

const TAB_OPTIONS = ["portfolio", "price"] as const;

type TabValue = (typeof TAB_OPTIONS)[number];

type HomeMobileTabsProps = {
  portfolio: ReactNode;
  price: ReactNode;
};

export const HomeMobileTabs = ({
  portfolio,
  price,
}: Readonly<HomeMobileTabsProps>) => {
  const t = useTranslations("HomeTabs");
  const [selected, setSelected] = useState<TabValue>("portfolio");
  const baseId = useId();
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const panelId = `${baseId}-panel`;

  const tabId = (value: TabValue) => `${baseId}-tab-${value}`;

  const handleKeyDown = (
    event: KeyboardEvent<HTMLButtonElement>,
    index: number,
  ) => {
    let nextIndex: number;

    switch (event.key) {
      case "ArrowRight":
        nextIndex = (index + 1) % TAB_OPTIONS.length;
        break;
      case "ArrowLeft":
        nextIndex = (index - 1 + TAB_OPTIONS.length) % TAB_OPTIONS.length;
        break;
      case "Home":
        nextIndex = 0;
        break;
      case "End":
        nextIndex = TAB_OPTIONS.length - 1;
        break;
      default:
        return;
    }

    event.preventDefault();
    setSelected(TAB_OPTIONS[nextIndex]);
    tabRefs.current[nextIndex]?.focus();
  };

  return (
    <div className="flex flex-col gap-6">
      <div
        role="tablist"
        aria-label={t("label")}
        className="flex w-fit items-center gap-0.5 rounded-lg bg-muted p-0.5"
      >
        {TAB_OPTIONS.map((option, index) => {
          const isSelected = selected === option;

          return (
            <Button
              key={option}
              ref={(node) => {
                tabRefs.current[index] = node;
              }}
              type="button"
              role="tab"
              id={tabId(option)}
              aria-selected={isSelected}
              aria-controls={panelId}
              tabIndex={isSelected ? 0 : -1}
              size="xs"
              variant="ghost"
              onClick={() => setSelected(option)}
              onKeyDown={(event) => handleKeyDown(event, index)}
              className={segmentedItemClass}
            >
              {t(option)}
            </Button>
          );
        })}
      </div>
      <div
        role="tabpanel"
        id={panelId}
        aria-labelledby={tabId(selected)}
        className="min-w-0"
      >
        {selected === "portfolio" ? portfolio : price}
      </div>
    </div>
  );
};
