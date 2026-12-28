"use client";

import { setDisplayPreferences, useDisplayPreferences } from "@/lib/display-preferences";
import { RadioGroup } from "./ui/choice";

/** Appearance and text size. Both change at once and are remembered on this device. */
export function DisplaySettings() {
  return (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,17rem),1fr))] gap-6">
      <AppearanceSetting />
      <TextSizeSetting />
    </div>
  );
}

function AppearanceSetting() {
  const { appearance } = useDisplayPreferences();
  return (
    <RadioGroup
      legend="Wygląd"
      value={appearance}
      onChange={(value) => setDisplayPreferences({ appearance: value })}
      options={[
        { value: "light", label: "Jasny", icon: "light" },
        { value: "dark", label: "Ciemny", icon: "dark" },
        { value: "system", label: "Jak w telefonie", icon: "device" },
      ]}
    />
  );
}

export function TextSizeSetting() {
  const { textSize } = useDisplayPreferences();
  return (
    <RadioGroup
      legend="Wielkość tekstu"
      value={textSize}
      onChange={(value) => setDisplayPreferences({ textSize: value })}
      options={[
        { value: "standard", label: "Standardowa" },
        { value: "large", label: "Duża" },
        { value: "extra-large", label: "Bardzo duża" },
      ]}
    />
  );
}
