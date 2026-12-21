import { Button } from "@silsilalabs/ui";
import { Languages } from "lucide-react";
import { useLocale } from "./i18n";

export function LanguageToggle() {
  const { locale, toggleLocale, t } = useLocale();
  const nextLabel = locale === "en" ? t("lang.shortAr") : t("lang.shortEn");
  return (
    <Button
      variant="ghost"
      size="sm"
      leadingIcon={Languages}
      className="theme-toggle lang-toggle"
      onClick={toggleLocale}
      aria-label={t("lang.switchLabel")}
      aria-pressed={locale === "ar"}
      title={t("lang.switchLabel")}
    >
      {nextLabel}
    </Button>
  );
}
