import { useState } from "react";
import { Ellipsis } from "lucide-react";
import { useTranslations } from "next-intl";
import styles from "./dashboard.module.css";

import {listingSection,listingSections,stageStarts} from "./listing-steps";
export {listingSections,listingSection,listingFieldSection,publicListingStage,stageStarts} from "./listing-steps";

const stageLabels = [
  "propertyStageDetails",
  "propertyStageMedia",
  "propertyStageReview",
] as const;
export function ListingProgress({
  step,
  onStep,
  disabled,
  missing,
  labelForField,
  onClear,
}: {
  step: number;
  onStep: (step: number) => void;
  disabled: boolean;
  missing: string[];
  labelForField: (field: string) => string;
  onClear: () => void;
}) {
  const t = useTranslations("Site");
  const [menu, setMenu] = useState(false);
  const active = listingSection(step);
  const remaining = listingSections
    .filter(section => section.stage === active.stage)
    .flatMap(section => section.keys.filter(key => missing.includes(key)));
  return (
    <header className={styles.listingProgress}>
      <nav className={styles.listingStages} aria-label={t("listingStages")}>
        {stageLabels.map((label, i) => (
          <button
            type="button"
            key={label}
            disabled={disabled}
            aria-current={active.stage === i ? "step" : undefined}
            onClick={() => onStep(stageStarts[i])}
          >
            <span>{i + 1}</span>
            {t(label)}
          </button>
        ))}
      </nav>
      <div className={styles.substepHeading}>
        <strong>{remaining.length ? t("listingNeeded") : t(stageLabels[active.stage])}</strong>
        <div
          className={styles.listingMenu}
          onPointerEnter={(e) => {
            if (e.pointerType === "mouse") setMenu(true);
          }}
          onPointerLeave={() => setMenu(false)}
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget)) setMenu(false);
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape") setMenu(false);
          }}
        >
          <button
            type="button"
            aria-label="Form options"
            aria-expanded={menu}
            onClick={() => setMenu(true)}
          >
            <Ellipsis size={20} />
          </button>
          {menu && (
            <div>
              <button
                type="button"
                disabled={disabled}
                onClick={() => {
                  setMenu(false);
                  onClear();
                }}
              >
                Clear form
              </button>
            </div>
          )}
        </div>
      </div>
      {remaining.length > 0 && (
        <p className={styles.remainingFields}>
          {remaining.map(labelForField).join(" · ")}
        </p>
      )}
    </header>
  );
}
